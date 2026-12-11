import { supabase } from '@/lib/supabase';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getPushSupportStatus(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
} {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
  const vapidConfigured = Boolean((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim());
  return {
    supported,
    permission: supported ? Notification.permission : 'unsupported',
    vapidConfigured,
  };
}

export async function subscribeToWebPush(userId: string): Promise<{ ok: boolean; message: string }> {
  const status = getPushSupportStatus();
  if (!status.supported) {
    return { ok: false, message: 'Web Push is not supported in this browser. In-app reminders remain active.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'Notification permission was not granted. You can re-enable it in browser settings.' };
  }

  const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();
  if (!vapidPublicKey) {
    return {
      ok: true,
      message: 'Browser notifications enabled! Add VITE_VAPID_PUBLIC_KEY to activate background Web Push when the app is closed.',
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    });
    const json = sub.toJSON();
    if (supabase && json.endpoint && json.keys?.p256dh && json.keys?.auth) {
      await supabase.from('push_subscriptions').upsert(
        {
          user_id: userId,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          user_agent: navigator.userAgent.slice(0, 180),
          is_active: true,
        },
        { onConflict: 'endpoint' }
      );
    }
    return { ok: true, message: 'Web Push subscribed! Remember: browser push is best-effort—always keep a native phone alarm for wake-up.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not register push subscription.',
    };
  }
}

export function isWithinQuietHours(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
  if (!startHHMM || !endHHMM) return false;
  if (startHHMM <= endHHMM) {
    return nowHHMM >= startHHMM && nowHHMM < endHHMM;
  }
  return nowHHMM >= startHHMM || nowHHMM < endHHMM;
}

export function triggerLocalNotificationPreview(title: string, body: string) {
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/icons/icon-192.svg' });
    } catch {
      // ignore if service-worker-only browser (e.g. Android Chrome)
    }
  }
}
