// Supabase Edge Function: send-push-notifications
// Supports two secure modes:
//   1. Scheduled Cron (header x-cron-secret): runs enqueue_due_notifications_tx() then dispatches pending Web Push.
//   2. Authenticated User Test Push (Authorization: Bearer <jwt>, body { action: "test_push" }): sends 1 test push to caller's own active subscriptions.
// NEVER sends friend activity notifications.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:noreply@duo-rise.local';
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

function isWithinQuietHours(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
  if (startHHMM <= endHHMM) {
    return nowHHMM >= startHHMM && nowHHMM < endHHMM;
  }
  return nowHHMM >= startHHMM || nowHHMM < endHHMM;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  const body = await req.json().catch(() => ({}));
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // Mode 2: Authenticated user "Test Notification" button
  if (body?.action === 'test_push') {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: uData, error: uErr } = await userClient.auth.getUser();
    if (uErr || !uData.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', uData.user.id)
      .eq('is_active', true);

    if (!subs || subs.length === 0) {
      return Response.json(
        { ok: false, error: 'No active Web Push subscription found on this device. Enable Push Notifications first.' },
        { status: 404, headers: corsHeaders }
      );
    }

    let delivered = 0;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: 'DUO — Test Notification',
            body: 'Push delivery is active! Just five minutes — your next mission awaits.',
            url: '/missions',
            tag: `duo-test-${Date.now()}`,
          })
        );
        delivered++;
      } catch (err: unknown) {
        const code = (err as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410) {
          await admin.from('push_subscriptions').update({ is_active: false, last_error: `Expired (${code})` }).eq('id', sub.id);
        }
      }
    }
    return Response.json({ ok: delivered > 0, delivered }, { headers: corsHeaders });
  }

  // Mode 1: Scheduled Cron Enqueue + Dispatch
  const providedSecret = req.headers.get('x-cron-secret') ?? '';
  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  // Step 1: Enqueue due reminders across all enabled users in their local timezones
  const { data: enqueuedCount } = await admin.rpc('enqueue_due_notifications_tx');

  // Step 2: Dispatch pending notifications
  const nowIso = new Date().toISOString();
  const { data: pending, error } = await admin
    .from('notifications')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', nowIso)
    .lt('retry_count', 3)
    .limit(50);

  if (error) {
    return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
  }

  let sentCount = 0;
  let skippedQuiet = 0;
  let cleanedExpired = 0;

  for (const notif of pending ?? []) {
    if (String(notif.category).includes('friend_activity')) {
      await admin.from('notifications').update({ status: 'dismissed' }).eq('id', notif.id);
      continue;
    }

    const [{ data: profile }, { data: prefs }, { data: subs }] = await Promise.all([
      admin.from('profiles').select('timezone').eq('id', notif.user_id).single(),
      admin.from('notification_preferences').select('*').eq('user_id', notif.user_id).single(),
      admin.from('push_subscriptions').select('*').eq('user_id', notif.user_id).eq('is_active', true),
    ]);

    if (!prefs?.enabled) {
      await admin.from('notifications').update({ status: 'dismissed' }).eq('id', notif.id);
      continue;
    }

    const tz = profile?.timezone || 'Asia/Kolkata';
    const localTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());

    if (
      prefs.quiet_hours_start &&
      prefs.quiet_hours_end &&
      isWithinQuietHours(localTime, prefs.quiet_hours_start.slice(0, 5), prefs.quiet_hours_end.slice(0, 5))
    ) {
      skippedQuiet++;
      continue;
    }

    let delivered = false;
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: notif.title,
            body: notif.body,
            url: notif.target_route || '/home',
            category: notif.category,
            tag: notif.dedupe_key,
          })
        );
        delivered = true;
      } catch (pushErr: unknown) {
        const statusCode = (pushErr as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin
            .from('push_subscriptions')
            .update({ is_active: false, last_error: `Expired (${statusCode})` })
            .eq('id', sub.id);
          cleanedExpired++;
        }
      }
    }

    if (delivered) {
      sentCount++;
      await admin.from('notifications').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', notif.id);
    } else {
      await admin
        .from('notifications')
        .update({
          retry_count: (notif.retry_count ?? 0) + 1,
          status: (notif.retry_count ?? 0) + 1 >= 3 ? 'failed' : 'pending',
        })
        .eq('id', notif.id);
    }
  }

  return Response.json(
    {
      ok: true,
      enqueuedCount: enqueuedCount ?? 0,
      processed: (pending ?? []).length,
      sentCount,
      skippedQuiet,
      cleanedExpired,
    },
    { headers: corsHeaders }
  );
});
