// Supabase Edge Function: pinterest-sync
// Official Pinterest API v5 integration (OAuth 2.0 + GET /v5/boards/{board_id}/pins).
// Zero scraping, zero undocumented APIs, zero paid endpoints.
// If PINTEREST_APP_ID / PINTEREST_APP_SECRET are not configured, reports apiConfigured: false
// so the client seamlessly uses the official Board widget + original daily motivational cards.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PINTEREST_API_BASE = 'https://api.pinterest.com/v5';
const DEFAULT_BOARD_URL = 'https://www.pinterest.com/nithyaganesh2352005/motivation/';

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function classifyPinCategory(title: string, description: string): string {
  const text = `${title} ${description}`.toLowerCase();
  if (/wake|morning|5am|6am|sunrise|early/.test(text)) return 'wake-up-early';
  if (/study|exam|focus|read|book|learn/.test(text)) return 'study-motivation';
  if (/code|coding|program|developer|software|tech/.test(text)) return 'coding-motivation';
  if (/gym|workout|fitness|run|train|muscle|health/.test(text)) return 'gym-fitness';
  if (/career|job|work|build|business|hustle/.test(text)) return 'career-success';
  if (/money|wealth|finance|invest|rich|freedom/.test(text)) return 'financial-independence';
  if (/stoic|marcus|seneca|epictetus|peace/.test(text)) return 'stoic-philosophy';
  if (/comeback|fail|restart|again|never give up/.test(text)) return 'comeback-motivation';
  if (/procrastinat|start now|do it|action/.test(text)) return 'stop-procrastinating';
  if (/dream|house|luxury|lifestyle|vision/.test(text)) return 'dream-lifestyle';
  if (/future|year|tomorrow|become/.test(text)) return 'future-self';
  if (/consisten|daily|habit|streak/.test(text)) return 'consistency';
  return 'discipline';
}

function isSafeRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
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
  const pinterestAppId = Deno.env.get('PINTEREST_APP_ID') || '';
  const pinterestAppSecret = Deno.env.get('PINTEREST_APP_SECRET') || '';
  const apiConfigured = Boolean(pinterestAppId && pinterestAppSecret);

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json(500, { error: 'Server configuration incomplete.' });
  }

  // Authenticate caller JWT
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json(401, { error: 'Authentication required.' });
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return json(401, { error: 'Invalid session.' });
  }
  const userId = userData.user.id;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const action = typeof body.action === 'string' ? body.action : 'status';

  // ==================== STATUS CHECK ====================
  if (action === 'status') {
    const { data: conn } = await adminClient
      .from('pinterest_oauth_connections')
      .select('synced_board_url, last_synced_at, token_expires_at')
      .eq('user_id', userId)
      .maybeSingle();

    return json(200, {
      ok: true,
      apiConfigured,
      connected: Boolean(conn),
      syncedBoardUrl: conn?.synced_board_url ?? DEFAULT_BOARD_URL,
      lastSyncedAt: conn?.last_synced_at ?? null,
    });
  }

  // If Pinterest Developer App credentials are not configured on the backend,
  // fail softly without error spam so the official Board Widget + Daily Cards continue working.
  if (!apiConfigured) {
    return json(200, {
      ok: false,
      apiConfigured: false,
      connected: false,
      message:
        'Official Pinterest API v5 app credentials are not configured on the backend. Continuing with the official live Board widget and original daily motivational cards.',
    });
  }

  // ==================== OAUTH AUTHORIZE URL ====================
  if (action === 'get_auth_url') {
    const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri : '';
    if (!isSafeRedirectUri(redirectUri)) {
      return json(400, { error: 'Invalid redirect URI.' });
    }
    const state = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await adminClient.from('pinterest_oauth_states').insert({
      state,
      user_id: userId,
      redirect_uri: redirectUri,
      expires_at: expiresAt,
    });

    const params = new URLSearchParams({
      client_id: pinterestAppId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'boards:read,pins:read',
      state,
    });

    return json(200, {
      ok: true,
      authUrl: `https://www.pinterest.com/oauth/?${params.toString()}`,
    });
  }

  // ==================== EXCHANGE CODE FOR TOKEN ====================
  const basicAuth = btoa(`${pinterestAppId}:${pinterestAppSecret}`);

  if (action === 'exchange_code') {
    const code = typeof body.code === 'string' ? body.code : '';
    const state = typeof body.state === 'string' ? body.state : '';
    if (!code || !state) {
      return json(400, { error: 'Missing authorization code or state.' });
    }

    const { data: stateRow } = await adminClient
      .from('pinterest_oauth_states')
      .select('user_id, redirect_uri, expires_at')
      .eq('state', state)
      .maybeSingle();

    await adminClient.from('pinterest_oauth_states').delete().eq('state', state);

    if (!stateRow || stateRow.user_id !== userId || new Date(stateRow.expires_at) < new Date()) {
      return json(400, { error: 'Expired or invalid OAuth state.' });
    }

    const tokenRes = await fetch(`${PINTEREST_API_BASE}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: stateRow.redirect_uri,
      }),
    });

    const tokenJson = (await tokenRes.json()) as Record<string, unknown>;
    if (!tokenRes.ok || typeof tokenJson.access_token !== 'string') {
      return json(400, { error: 'Pinterest OAuth token exchange failed.' });
    }

    const expiresInSec = Number(tokenJson.expires_in ?? 2592000);
    const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

    await adminClient.from('pinterest_oauth_connections').upsert({
      user_id: userId,
      access_token: tokenJson.access_token,
      refresh_token: typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token : null,
      token_expires_at: expiresAtIso,
      scope: typeof tokenJson.scope === 'string' ? tokenJson.scope : 'boards:read pins:read',
      synced_board_url: DEFAULT_BOARD_URL,
    });

    return json(200, { ok: true, connected: true });
  }

  // ==================== DISCONNECT ====================
  if (action === 'disconnect') {
    await adminClient.from('pinterest_oauth_connections').delete().eq('user_id', userId);
    return json(200, { ok: true, connected: false });
  }

  // ==================== SYNC BOARD PINS (GET /v5/boards & /v5/boards/{id}/pins) ====================
  if (action === 'sync_board_pins') {
    const targetBoardUrl =
      typeof body.boardUrl === 'string' && body.boardUrl.includes('pinterest.com')
        ? body.boardUrl
        : DEFAULT_BOARD_URL;

    const { data: conn } = await adminClient
      .from('pinterest_oauth_connections')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!conn) {
      return json(401, { error: 'Pinterest API sync is not connected yet.' });
    }

    let accessToken = String(conn.access_token);
    if (new Date(conn.token_expires_at).getTime() - Date.now() < 5 * 60 * 1000 && conn.refresh_token) {
      const refreshRes = await fetch(`${PINTEREST_API_BASE}/oauth/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: String(conn.refresh_token),
        }),
      });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as Record<string, unknown>;
        if (typeof refreshed.access_token === 'string') {
          accessToken = refreshed.access_token;
          const nextExp = new Date(Date.now() + Number(refreshed.expires_in ?? 2592000) * 1000).toISOString();
          await adminClient
            .from('pinterest_oauth_connections')
            .update({
              access_token: accessToken,
              refresh_token:
                typeof refreshed.refresh_token === 'string' ? refreshed.refresh_token : conn.refresh_token,
              token_expires_at: nextExp,
            })
            .eq('user_id', userId);
        }
      }
    }

    // 1. Fetch authorized user's boards via GET /v5/boards
    const boardsRes = await fetch(`${PINTEREST_API_BASE}/boards?page_size=25`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!boardsRes.ok) {
      return json(502, { error: `Pinterest API /v5/boards returned HTTP ${boardsRes.status}.` });
    }
    const boardsData = (await boardsRes.json()) as { items?: Array<Record<string, unknown>> };
    const boards = boardsData.items ?? [];

    // Match board slug (e.g. "motivation") from targetBoardUrl or fall back to first board
    const targetSlug = targetBoardUrl.replace(/\/+$/, '').split('/').pop()?.toLowerCase() || 'motivation';
    const matchedBoard =
      boards.find((b) => String(b.name || '').toLowerCase() === targetSlug) ??
      boards.find((b) => String(b.name || '').toLowerCase().includes(targetSlug)) ??
      boards[0];

    if (!matchedBoard?.id) {
      return json(404, { error: 'No matching Pinterest board found in the authorized account.' });
    }

    const boardId = String(matchedBoard.id);

    // 2. Retrieve up to 50 Pins from the board via GET /v5/boards/{board_id}/pins
    const pinsRes = await fetch(`${PINTEREST_API_BASE}/boards/${encodeURIComponent(boardId)}/pins?page_size=50`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!pinsRes.ok) {
      return json(502, { error: `Pinterest API /v5/boards/{board_id}/pins returned HTTP ${pinsRes.status}.` });
    }
    const pinsPayload = (await pinsRes.json()) as { items?: Array<Record<string, unknown>> };
    const rawPins = pinsPayload.items ?? [];

    // Deduplicate by pin_id and preserve original creator attribution
    const seenIds = new Set<string>();
    const rowsToUpsert: Array<Record<string, unknown>> = [];

    for (const p of rawPins) {
      const pinId = String(p.id || '').trim();
      if (!pinId || seenIds.has(pinId)) continue;
      seenIds.add(pinId);

      const title = String(p.title || p.alt_text || 'Pinterest Motivation Poster').trim().slice(0, 140);
      const description = String(p.description || '');
      const ownerObj = (p.board_owner as Record<string, unknown> | undefined) ?? {};
      const creatorUsername = ownerObj.username ? `@${String(ownerObj.username)}` : '';
      let domainNote = '';
      if (typeof p.link === 'string' && p.link.startsWith('http')) {
        try {
          domainNote = new URL(p.link).hostname.replace(/^www\./, '');
        } catch {
          domainNote = '';
        }
      }
      const attribution = [creatorUsername, domainNote].filter(Boolean).join(' • ') || 'Pinterest Creator';

      rowsToUpsert.push({
        user_id: userId,
        pin_url: `https://www.pinterest.com/pin/${pinId}/`,
        pin_id: pinId,
        title,
        category_slug: classifyPinCategory(title, description),
        collection_name: String(matchedBoard.name || 'Motivation'),
        creator_attribution: attribution,
        source_board_url: targetBoardUrl,
        is_available: true,
      });
    }

    if (rowsToUpsert.length > 0) {
      const { error: upsertErr } = await adminClient
        .from('pinterest_pins')
        .upsert(rowsToUpsert, { onConflict: 'user_id,pin_id' });
      if (upsertErr) {
        return json(500, { error: upsertErr.message });
      }
    }

    const nowIso = new Date().toISOString();
    await adminClient
      .from('pinterest_oauth_connections')
      .update({
        synced_board_id: boardId,
        synced_board_url: targetBoardUrl,
        last_synced_at: nowIso,
      })
      .eq('user_id', userId);

    return json(200, {
      ok: true,
      syncedCount: rowsToUpsert.length,
      boardName: String(matchedBoard.name || 'Motivation'),
      lastSyncedAt: nowIso,
    });
  }

  return json(400, { error: 'Unsupported pinterest-sync action.' });
});
