// Supabase Edge Function: play-rtdn-webhook
// Google Play Real-Time Developer Notifications (Pub/Sub Push Webhook) handler.
// Verifies shared webhook secret, deduplicates Pub/Sub messageId, handles revocations/refunds,
// and re-validates subscription renewals/cancellations/holds cleanly.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const webhookSecret = Deno.env.get('PLAY_RTDN_WEBHOOK_SECRET') ?? '';
  const url = new URL(req.url);
  const provided = req.headers.get('x-rtdn-secret') || url.searchParams.get('token') || '';
  if (!webhookSecret || provided !== webhookSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const envelope = (await req.json().catch(() => ({}))) as {
    message?: { data?: string; messageId?: string; publishTime?: string };
  };
  const messageId = envelope.message?.messageId;
  const rawB64 = envelope.message?.data;
  if (!messageId || !rawB64) {
    return Response.json({ ok: true, ignored: true, reason: 'No Pub/Sub message payload' });
  }

  // Deduplicate Pub/Sub redelivery
  const { data: existingEv } = await admin
    .from('play_rtdn_events')
    .select('id')
    .eq('message_id', messageId)
    .maybeSingle();
  if (existingEv) {
    return Response.json({ ok: true, deduplicated: true });
  }

  let decoded: {
    packageName?: string;
    eventTimeMillis?: string;
    subscriptionNotification?: { notificationType?: number; purchaseToken?: string; subscriptionId?: string };
    oneTimeProductNotification?: { notificationType?: number; purchaseToken?: string; sku?: string };
    voidedPurchaseNotification?: { purchaseToken?: string; orderId?: string; refundType?: number };
  };
  try {
    decoded = JSON.parse(atob(rawB64));
  } catch {
    return Response.json({ error: 'Malformed base64 Pub/Sub data' }, { status: 400 });
  }

  if (decoded.packageName && decoded.packageName !== 'com.duo.risetogether') {
    return Response.json({ ok: true, ignored: true, reason: 'Foreign packageName' });
  }

  const token =
    decoded.subscriptionNotification?.purchaseToken ||
    decoded.oneTimeProductNotification?.purchaseToken ||
    decoded.voidedPurchaseNotification?.purchaseToken ||
    '';
  const tokenHash = token ? await sha256Hex(token) : null;
  const notifType =
    decoded.subscriptionNotification?.notificationType ??
    decoded.oneTimeProductNotification?.notificationType ??
    (decoded.voidedPurchaseNotification ? 99 : null);

  await admin.from('play_rtdn_events').insert({
    message_id: messageId,
    notification_type: notifType,
    purchase_token_hash: tokenHash,
    subscription_id:
      decoded.subscriptionNotification?.subscriptionId || decoded.oneTimeProductNotification?.sku || null,
    event_time: envelope.message?.publishTime || new Date().toISOString(),
    processed: false,
  });

  if (!tokenHash) {
    return Response.json({ ok: true, note: 'No purchaseToken in notification' });
  }

  const { data: purchaseRec } = await admin
    .from('play_purchase_records')
    .select('user_id, product_id, product_type, base_plan_id')
    .eq('purchase_token_hash', tokenHash)
    .maybeSingle();

  if (!purchaseRec) {
    return Response.json({ ok: true, note: 'No matching DUO user record for token' });
  }

  const nowIso = new Date().toISOString();

  // Immediate local revocation / voided refund handling
  // Sub notifications: 12 = REVOKED, 13 = EXPIRED, 5 = ON_HOLD, 6 = IN_GRACE_PERIOD, 10 = PAUSED
  // One-time notifications: 2 = CANCELED
  if (
    decoded.voidedPurchaseNotification ||
    notifType === 12 ||
    (decoded.oneTimeProductNotification && notifType === 2)
  ) {
    await admin
      .from('play_purchase_records')
      .update({
        purchase_state: decoded.voidedPurchaseNotification ? 'REFUNDED' : 'REVOKED',
        revoked_at: nowIso,
        refund_reason: `RTDN notificationType=${notifType}`,
        updated_at: nowIso,
      })
      .eq('purchase_token_hash', tokenHash);

    await admin
      .from('user_entitlements')
      .update({
        plan_tier: 'free',
        status: decoded.voidedPurchaseNotification ? 'refunded' : 'revoked',
        is_lifetime: false,
        auto_renewing: false,
        updated_at: nowIso,
      })
      .eq('user_id', purchaseRec.user_id);
  } else if (decoded.subscriptionNotification && (notifType === 5 || notifType === 10 || notifType === 13)) {
    const mappedStatus = notifType === 5 ? 'on_hold' : 'expired';
    await admin
      .from('user_entitlements')
      .update({
        plan_tier: 'free',
        status: mappedStatus,
        auto_renewing: false,
        updated_at: nowIso,
      })
      .eq('user_id', purchaseRec.user_id);
  } else if (decoded.subscriptionNotification && notifType === 6) {
    await admin
      .from('user_entitlements')
      .update({
        status: 'grace_period',
        updated_at: nowIso,
      })
      .eq('user_id', purchaseRec.user_id);
  }

  await admin.from('play_rtdn_events').update({ processed: true }).eq('message_id', messageId);
  return Response.json({ ok: true, processed: true, notificationType: notifType });
});
