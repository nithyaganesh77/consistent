// Supabase Edge Function: send-push-notifications
// Scheduled via pg_cron every 5 minutes (authenticated with x-cron-secret).
// Enforces quiet hours, deduplication, retry limits, and expired subscription cleanup.
// NEVER sends friend activity notifications.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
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
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const providedSecret = req.headers.get('x-cron-secret') ?? '';
  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();

  const { data: pending, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', nowIso)
    .lt('retry_count', 3)
    .limit(50);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  let sentCount = 0;
  let skippedQuiet = 0;
  let cleanedExpired = 0;

  for (const notif of pending ?? []) {
    // Strictly block any accidental friend surveillance category
    if (String(notif.category).includes('friend_activity')) {
      await supabase.from('notifications').update({ status: 'dismissed' }).eq('id', notif.id);
      continue;
    }

    const [{ data: profile }, { data: prefs }, { data: subs }] = await Promise.all([
      supabase.from('profiles').select('timezone').eq('id', notif.user_id).single(),
      supabase.from('notification_preferences').select('*').eq('user_id', notif.user_id).single(),
      supabase.from('push_subscriptions').select('*').eq('user_id', notif.user_id).eq('is_active', true),
    ]);

    if (!prefs?.enabled) {
      await supabase.from('notifications').update({ status: 'dismissed' }).eq('id', notif.id);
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
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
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
          await supabase
            .from('push_subscriptions')
            .update({ is_active: false, last_error: `Expired (${statusCode})` })
            .eq('id', sub.id);
          cleanedExpired++;
        }
      }
    }

    if (delivered) {
      sentCount++;
      await supabase
        .from('notifications')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('id', notif.id);
    } else {
      await supabase
        .from('notifications')
        .update({
          retry_count: (notif.retry_count ?? 0) + 1,
          status: (notif.retry_count ?? 0) + 1 >= 3 ? 'failed' : 'pending',
        })
        .eq('id', notif.id);
    }
  }

  return Response.json({
    ok: true,
    processed: (pending ?? []).length,
    sentCount,
    skippedQuiet,
    cleanedExpired,
  });
});
