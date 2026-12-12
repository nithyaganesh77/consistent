// Supabase Edge Function: verify-play-purchase
// Server-side Google Play Billing purchase verification, acknowledgement, restoration & entitlement read.
// Fails closed if GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not configured or Play Developer API rejects token.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PACKAGE_NAME = 'com.duo.risetogether';
const ALLOWED_SUB_PRODUCT = 'duo_pro_subscription';
const ALLOWED_LIFETIME_PRODUCT = 'duo_pro_lifetime';

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function base64UrlEncode(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----(?:BEGIN|END)[^-]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getGooglePlayAccessToken(saJsonRaw: string): Promise<string> {
  const sa = JSON.parse(saJsonRaw) as { client_email?: string; private_key?: string; token_uri?: string };
  if (!sa.client_email || !sa.private_key) {
    throw new Error('Invalid Google Play service account JSON.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const tokenRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || `Google OAuth token exchange failed (${tokenRes.status}).`);
  }
  return tokenData.access_token;
}

export async function verifyAndPersistPlayToken(params: {
  adminClient: ReturnType<typeof createClient>;
  userId: string;
  purchaseToken: string;
  productId: string;
  productType: 'subs' | 'inapp';
  basePlanId?: string | null;
  orderId?: string | null;
  accessToken: string;
}): Promise<{ ok: boolean; statusCode: number; error?: string }> {
  const { adminClient, userId, purchaseToken, productId, productType, basePlanId, orderId, accessToken } = params;
  const tokenHash = await sha256Hex(purchaseToken);

  // Prevent cross-account token replay
  const { data: existingRecord } = await adminClient
    .from('play_purchase_records')
    .select('user_id')
    .eq('purchase_token_hash', tokenHash)
    .maybeSingle();

  if (existingRecord && String(existingRecord.user_id) !== userId) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Purchase token is already linked to another DUO account.',
    };
  }

  const nowIso = new Date().toISOString();

  if (productType === 'subs') {
    if (productId !== ALLOWED_SUB_PRODUCT) {
      return { ok: false, statusCode: 400, error: 'Unsupported subscription product ID.' };
    }
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    const data = (await res.json().catch(() => ({}))) as {
      subscriptionState?: string;
      latestOrderId?: string;
      acknowledgementState?: string;
      lineItems?: Array<{
        productId?: string;
        expiryTime?: string;
        autoRenewingPlan?: { autoRenewEnabled?: boolean };
        offerDetails?: { basePlanId?: string };
      }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, statusCode: 400, error: data.error?.message || `Play API returned ${res.status}` };
    }

    const line = data.lineItems?.[0];
    const playState = String(data.subscriptionState || 'SUBSCRIPTION_STATE_UNSPECIFIED');
    const resolvedBasePlan = line?.offerDetails?.basePlanId || basePlanId || 'monthly';
    const expiryIso = line?.expiryTime || null;
    const expiryMs = expiryIso ? new Date(expiryMsStringSafe(expiryIso)).getTime() : 0;
    const autoRenewing = Boolean(line?.autoRenewingPlan?.autoRenewEnabled);
    const acked = data.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';

    let entStatus = 'expired';
    let planTier = 'free';
    if (playState === 'SUBSCRIPTION_STATE_ACTIVE') {
      entStatus = 'active';
      planTier = expiryMs > Date.now() ? 'pro' : 'free';
    } else if (playState === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD') {
      entStatus = 'grace_period';
      planTier = expiryMs > Date.now() ? 'pro' : 'free';
    } else if (playState === 'SUBSCRIPTION_STATE_ON_HOLD') {
      entStatus = 'on_hold';
      planTier = 'free';
    } else if (playState === 'SUBSCRIPTION_STATE_CANCELED') {
      entStatus = expiryMs > Date.now() ? 'active' : 'expired';
      planTier = expiryMs > Date.now() ? 'pro' : 'free';
    } else {
      entStatus = 'expired';
      planTier = 'free';
    }

    // Acknowledge unacknowledged active subscriptions cleanly
    if (!acked && planTier === 'pro') {
      const ackUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
      await fetch(ackUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ developerPayload: userId }),
      }).catch(() => undefined);
    }

    await adminClient.from('play_purchase_records').upsert(
      {
        user_id: userId,
        purchase_token_hash: tokenHash,
        order_id: data.latestOrderId || orderId || null,
        product_id: productId,
        base_plan_id: resolvedBasePlan,
        product_type: 'subs',
        purchase_state: playState,
        acknowledgement_state: acked || planTier === 'pro' ? 'acknowledged' : 'unacknowledged',
        expiry_time: expiryIso,
        auto_renewing: autoRenewing,
        raw_verified_payload: data,
        updated_at: nowIso,
      },
      { onConflict: 'purchase_token_hash' }
    );

    await adminClient.from('user_entitlements').upsert(
      {
        user_id: userId,
        plan_tier: planTier,
        billing_cycle: resolvedBasePlan === 'annual' ? 'annual' : 'monthly',
        status: entStatus,
        is_lifetime: false,
        product_id: productId,
        base_plan_id: resolvedBasePlan,
        order_id: data.latestOrderId || orderId || null,
        current_period_start: nowIso,
        current_period_end: expiryIso,
        auto_renewing: autoRenewing,
        source: 'google_play',
        verified_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    );

    return { ok: true, statusCode: 200 };
  }

  // One-time Lifetime Purchase (duo_pro_lifetime)
  if (productId !== ALLOWED_LIFETIME_PRODUCT) {
    return { ok: false, statusCode: 400, error: 'Unsupported one-time product ID.' };
  }
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  const data = (await res.json().catch(() => ({}))) as {
    purchaseState?: number; // 0 = Purchased, 1 = Canceled, 2 = Pending
    acknowledgementState?: number; // 0 = Yet to acknowledge, 1 = Acknowledged
    orderId?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    return { ok: false, statusCode: 400, error: data.error?.message || `Play API returned ${res.status}` };
  }

  const stateNum = Number(data.purchaseState ?? 1);
  const acked = Number(data.acknowledgementState ?? 0) === 1;
  const isPurchased = stateNum === 0;
  const entStatus = stateNum === 0 ? 'active' : stateNum === 2 ? 'on_hold' : 'refunded';
  const planTier = isPurchased ? 'pro' : 'free';

  if (isPurchased && !acked) {
    const ackUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
    await fetch(ackUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ developerPayload: userId }),
    }).catch(() => undefined);
  }

  await adminClient.from('play_purchase_records').upsert(
    {
      user_id: userId,
      purchase_token_hash: tokenHash,
      order_id: data.orderId || orderId || null,
      product_id: productId,
      base_plan_id: 'lifetime',
      product_type: 'inapp',
      purchase_state: `STATE_${stateNum}`,
      acknowledgement_state: acked || isPurchased ? 'acknowledged' : 'unacknowledged',
      expiry_time: null,
      auto_renewing: false,
      raw_verified_payload: data,
      updated_at: nowIso,
    },
    { onConflict: 'purchase_token_hash' }
  );

  await adminClient.from('user_entitlements').upsert(
    {
      user_id: userId,
      plan_tier: planTier,
      billing_cycle: 'lifetime',
      status: entStatus,
      is_lifetime: isPurchased,
      product_id: productId,
      base_plan_id: 'lifetime',
      order_id: data.orderId || orderId || null,
      current_period_start: nowIso,
      current_period_end: null,
      auto_renewing: false,
      source: 'google_play',
      verified_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );

  return { ok: true, statusCode: 200 };
}

function expiryMsStringSafe(raw: string): string {
  return raw;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json(401, { error: 'Unauthorized.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const playSaJson = Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: uData, error: uErr } = await userClient.auth.getUser();
  if (uErr || !uData.user) return json(401, { error: 'Unauthorized.' });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action : 'get_entitlement';

  if (action === 'get_entitlement') {
    const { data, error } = await userClient.rpc('get_my_effective_entitlement_tx');
    if (error) return json(500, { error: error.message });
    return json(200, { ok: true, entitlement: data });
  }

  // Fail closed unless Google Play Developer API service account secret is configured
  if (!playSaJson) {
    return json(503, {
      error: 'Google Play server verification credentials are not yet configured. Pro access requires server verification.',
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let googleToken: string;
  try {
    googleToken = await getGooglePlayAccessToken(playSaJson);
  } catch (err) {
    return json(500, { error: err instanceof Error ? err.message : 'Google Play auth error.' });
  }

  if (action === 'verify_purchase') {
    const purchaseToken = typeof body.purchaseToken === 'string' ? body.purchaseToken.trim() : '';
    const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
    const productType = body.productType === 'inapp' ? 'inapp' : 'subs';
    const basePlanId = typeof body.basePlanId === 'string' ? body.basePlanId : null;
    const orderId = typeof body.orderId === 'string' ? body.orderId : null;

    if (!purchaseToken || !productId) {
      return json(400, { error: 'Missing purchaseToken or productId.' });
    }

    const res = await verifyAndPersistPlayToken({
      adminClient,
      userId: uData.user.id,
      purchaseToken,
      productId,
      productType,
      basePlanId,
      orderId,
      accessToken: googleToken,
    });
    if (!res.ok) return json(res.statusCode, { error: res.error || 'Verification rejected.' });

    const { data: ent } = await userClient.rpc('get_my_effective_entitlement_tx');
    return json(200, { ok: true, entitlement: ent });
  }

  if (action === 'restore_purchases') {
    const purchases = Array.isArray(body.purchases) ? body.purchases : [];
    let verifiedCount = 0;
    for (const raw of purchases) {
      const p = raw as Record<string, unknown>;
      const purchaseToken = typeof p.purchaseToken === 'string' ? p.purchaseToken.trim() : '';
      const productId = typeof p.productId === 'string' ? p.productId.trim() : '';
      const productType = p.productType === 'inapp' ? 'inapp' : 'subs';
      if (!purchaseToken || !productId) continue;
      const res = await verifyAndPersistPlayToken({
        adminClient,
        userId: uData.user.id,
        purchaseToken,
        productId,
        productType,
        basePlanId: typeof p.basePlanId === 'string' ? p.basePlanId : null,
        orderId: typeof p.orderId === 'string' ? p.orderId : null,
        accessToken: googleToken,
      });
      if (res.ok) verifiedCount++;
    }
    const { data: ent } = await userClient.rpc('get_my_effective_entitlement_tx');
    return json(200, { ok: true, restoredCount: verifiedCount, entitlement: ent });
  }

  return json(400, { error: 'Unknown billing action.' });
});
