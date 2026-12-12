import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createAndroidKeystoreAuthStorage, isNativeAndroid } from '@/lib/nativeAndroid';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
// Supports both Supabase's new publishable key (sb_publishable_...) and legacy anon JWT key
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('your-project')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        ...(isNativeAndroid() ? { storage: createAndroidKeystoreAuthStorage() } : {}),
      },
    })
  : null;

export async function checkSupabaseHealth(): Promise<{
  ok: boolean;
  status?: number;
  message: string;
}> {
  if (!isSupabaseConfigured) {
    return { ok: false, message: 'Supabase URL or publishable key is not configured.' };
  }
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseKey },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, message: `Supabase responded with HTTP ${res.status}.` };
    }
    return { ok: true, status: res.status, message: 'Connected to Supabase Auth & API.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to reach Supabase host.',
    };
  }
}
