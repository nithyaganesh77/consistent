// Supabase Edge Function: resolve-pinterest-url
// SSRF-hardened redirect resolver for official https://pin.it/ short links ONLY.
// Strict allowlist enforced at EVERY redirect hop; rejects private IPs, localhost,
// non-HTTPS schemes, and non-Pinterest domains. Uses HEAD only (zero HTML scraping).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PINTEREST_FINAL_HOST = /^(?:[a-z]{2}\.|www\.)?pinterest\.(?:com|co\.uk|ca|de|fr|in|jp|com\.au|es|it)$/i;
const ALLOWED_HOP_HOSTS = /^(?:pin\.it|api\.pinterest\.com|(?:[a-z]{2}\.|www\.)?pinterest\.(?:com|co\.uk|ca|de|fr|in|jp|com\.au|es|it))$/i;

function isSafePinterestHop(url: URL): boolean {
  if (url.protocol !== 'https:') return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  // Explicitly block IP literals & internal hosts
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || host === 'localhost' || host.endsWith('.local')) {
    return false;
  }
  return ALLOWED_HOP_HOSTS.test(host);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  let rawUrl = '';
  try {
    const body = await req.json();
    rawUrl = String(body?.url ?? '').trim();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers: corsHeaders });
  }

  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    return Response.json({ error: 'Invalid URL' }, { status: 400, headers: corsHeaders });
  }

  if (current.protocol !== 'https:' || current.hostname.toLowerCase() !== 'pin.it') {
    return Response.json({ error: 'Only https://pin.it/ short links are permitted.' }, { status: 400, headers: corsHeaders });
  }

  let nextUrl = current;
  for (let i = 0; i < 4; i++) {
    if (!isSafePinterestHop(nextUrl)) {
      return Response.json({ error: 'Redirect left approved Pinterest domains.' }, { status: 400, headers: corsHeaders });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let res: Response;
    try {
      res = await fetch(nextUrl.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    const loc = res.headers.get('location');
    if (!loc) break;
    const resolved = new URL(loc, nextUrl);
    if (!isSafePinterestHop(resolved)) {
      return Response.json({ error: 'Blocked redirect to unapproved host.' }, { status: 400, headers: corsHeaders });
    }
    nextUrl = resolved;

    if (PINTEREST_FINAL_HOST.test(resolved.hostname)) {
      const canonical = `https://www.pinterest.com${resolved.pathname.replace(/\/?$/, '/')}`;
      return Response.json({ ok: true, canonicalUrl: canonical }, { headers: corsHeaders });
    }
  }

  return Response.json(
    { error: 'Could not resolve short link to an official pinterest.com Pin or Board URL.' },
    { status: 422, headers: corsHeaders }
  );
});
