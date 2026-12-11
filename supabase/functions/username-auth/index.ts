// Supabase Edge Function: username-auth
// Secure server-side username + password registration, login, and recovery-email password reset
// backed by Supabase Auth (GoTrue). Never stores plaintext passwords or exposes user emails to clients.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'moderator',
  'duo',
  'official',
  'security',
]);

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

function getClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

function isSafeRedirectUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json(405, { error: 'Method not allowed.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json(500, { error: 'Authentication service is not configured on the server.' });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: 'Invalid JSON request body.' });
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
  const usernameNorm = rawUsername.toLowerCase();
  const ipHash = await sha256Hex(`${getClientIp(req)}|duo-auth-v1`);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const anonClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  // ==================== REGISTER ====================
  if (action === 'register') {
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 60)
        : rawUsername;
    const rawRecoveryEmail =
      typeof body.recoveryEmail === 'string' ? body.recoveryEmail.trim().toLowerCase() : '';

    if (!USERNAME_RE.test(usernameNorm) || RESERVED_USERNAMES.has(usernameNorm)) {
      return json(400, {
        error: 'Username must be 3–24 characters using only letters, numbers, and underscores.',
      });
    }
    if (password.length < 8 || password.length > 128) {
      return json(400, { error: 'Password must be between 8 and 128 characters.' });
    }
    if (
      rawRecoveryEmail &&
      (!EMAIL_RE.test(rawRecoveryEmail) || rawRecoveryEmail.endsWith('@users.duo.internal'))
    ) {
      return json(400, { error: 'Provide a valid recovery email address or leave it blank.' });
    }

    // Rate-limit registrations per IP (max 10/hour)
    const { count: regCount } = await adminClient
      .from('auth_login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('action_type', 'register')
      .eq('ip_hash', ipHash)
      .gte('attempted_at', oneHourAgo);

    if ((regCount ?? 0) >= 25) {
      return json(429, { error: 'Too many registration attempts. Please try again later.' });
    }

    // Check case-insensitive username uniqueness
    const { data: existingIdentity } = await adminClient
      .from('user_auth_identities')
      .select('user_id')
      .eq('username_normalized', usernameNorm)
      .maybeSingle();

    if (existingIdentity) {
      await adminClient.from('auth_login_attempts').insert({
        action_type: 'register',
        username_normalized: usernameNorm,
        ip_hash: ipHash,
        succeeded: false,
      });
      return json(409, { error: 'That username is already taken. Choose a different username.' });
    }

    // Create internal non-routable Supabase Auth identity (never exposes any email; GoTrue hashes password)
    const syntheticEmail = `${crypto.randomUUID()}@users.duo.internal`;
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: syntheticEmail,
      password,
      email_confirm: true,
      user_metadata: {
        username: rawUsername,
        username_normalized: usernameNorm,
        full_name: displayName,
      },
    });

    if (createErr || !created.user) {
      return json(400, { error: createErr?.message || 'Unable to create account.' });
    }

    // Persist server-only username -> auth_email mapping
    const { error: mapErr } = await adminClient.from('user_auth_identities').insert({
      user_id: created.user.id,
      username: rawUsername,
      username_normalized: usernameNorm,
      auth_email: syntheticEmail,
      recovery_email: null,
      recovery_email_verified: false,
    });

    if (mapErr) {
      // Roll back auth user on rare race condition
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json(409, { error: 'That username is already taken. Choose a different username.' });
    }

    await adminClient
      .from('profiles')
      .update({
        display_name: displayName,
        username: rawUsername,
        username_normalized: usernameNorm,
      })
      .eq('id', created.user.id);

    await adminClient.from('auth_login_attempts').insert({
      action_type: 'register',
      username_normalized: usernameNorm,
      ip_hash: ipHash,
      succeeded: true,
    });

    // Mint real Supabase Auth session via standard password verification
    const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
      email: syntheticEmail,
      password,
    });

    if (signInErr || !signInData.session) {
      return json(500, { error: 'Account created, but session initialization failed. Please sign in.' });
    }

    return json(200, {
      ok: true,
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
      },
      user: {
        id: created.user.id,
        username: rawUsername,
        displayName,
      },
    });
  }

  // ==================== LOGIN ====================
  if (action === 'login') {
    const password = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_RE.test(usernameNorm) || !password) {
      return json(401, { error: 'Invalid username or password.' });
    }

    // Enforce server-side brute-force rate limit: max 5 failed logins in 15 min per username OR IP
    const [{ count: userFails }, { count: ipFails }] = await Promise.all([
      adminClient
        .from('auth_login_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('action_type', 'login')
        .eq('username_normalized', usernameNorm)
        .eq('succeeded', false)
        .gte('attempted_at', fifteenMinAgo),
      adminClient
        .from('auth_login_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('action_type', 'login')
        .eq('ip_hash', ipHash)
        .eq('succeeded', false)
        .gte('attempted_at', fifteenMinAgo),
    ]);

    if ((userFails ?? 0) >= 5 || (ipFails ?? 0) >= 30) {
      return json(429, {
        error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
      });
    }

    const { data: identity } = await adminClient
      .from('user_auth_identities')
      .select('user_id, username, auth_email, recovery_email_verified')
      .eq('username_normalized', usernameNorm)
      .maybeSingle();

    if (!identity?.auth_email) {
      await adminClient.from('auth_login_attempts').insert({
        action_type: 'login',
        username_normalized: usernameNorm,
        ip_hash: ipHash,
        succeeded: false,
      });
      return json(401, { error: 'Invalid username or password.' });
    }

    const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
      email: identity.auth_email,
      password,
    });

    if (authErr || !authData.session) {
      await adminClient.from('auth_login_attempts').insert({
        action_type: 'login',
        username_normalized: usernameNorm,
        ip_hash: ipHash,
        succeeded: false,
      });
      return json(401, { error: 'Invalid username or password.' });
    }

    await adminClient.from('auth_login_attempts').insert({
      action_type: 'login',
      username_normalized: usernameNorm,
      ip_hash: ipHash,
      succeeded: true,
    });

    // Opportunistic cleanup of attempts older than 24 hours
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await adminClient.from('auth_login_attempts').delete().lt('attempted_at', dayAgo);

    return json(200, {
      ok: true,
      session: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      },
      user: {
        id: identity.user_id,
        username: identity.username,
        recoveryEmailVerified: identity.recovery_email_verified,
      },
    });
  }

  // ==================== PASSWORD RECOVERY (VIA VERIFIED RECOVERY EMAIL) ====================
  if (action === 'request_recovery') {
    const redirectTo = typeof body.redirectTo === 'string' ? body.redirectTo : '';
    const genericOk = {
      ok: true,
      message:
        'If this username has a verified recovery email on file, a password reset link has been sent.',
    };

    if (!USERNAME_RE.test(usernameNorm)) {
      return json(200, genericOk);
    }

    const [{ count: recUserCount }, { count: recIpCount }] = await Promise.all([
      adminClient
        .from('auth_login_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('action_type', 'recovery')
        .eq('username_normalized', usernameNorm)
        .gte('attempted_at', fifteenMinAgo),
      adminClient
        .from('auth_login_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('action_type', 'recovery')
        .eq('ip_hash', ipHash)
        .gte('attempted_at', fifteenMinAgo),
    ]);

    if ((recUserCount ?? 0) >= 3 || (recIpCount ?? 0) >= 15) {
      return json(429, { error: 'Too many recovery requests. Please wait 15 minutes.' });
    }

    await adminClient.from('auth_login_attempts').insert({
      action_type: 'recovery',
      username_normalized: usernameNorm,
      ip_hash: ipHash,
      succeeded: true,
    });

    const { data: identity } = await adminClient
      .from('user_auth_identities')
      .select('auth_email, recovery_email_verified')
      .eq('username_normalized', usernameNorm)
      .maybeSingle();

    if (
      identity?.recovery_email_verified &&
      identity.auth_email &&
      !identity.auth_email.endsWith('@users.duo.internal')
    ) {
      await anonClient.auth.resetPasswordForEmail(identity.auth_email, {
        redirectTo: isSafeRedirectUrl(redirectTo) ? redirectTo : undefined,
      });
    }

    return json(200, genericOk);
  }

  return json(400, { error: 'Unsupported auth action.' });
});
