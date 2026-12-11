// Supabase Edge Function: resolve-pinterest-url
// Strictly resolves official https://pin.it/<code?> redirect Location headers
// into canonical https://www.pinterest.com/... Pin or Board URLs.
// NEVER scrapes page HTML, NEVER downloads images, and NEVER calls paid APIs.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PINTEREST_HOST_REGEX = /^(?:[a-z]{2}\.|www\.)?pinterest\.(?:com|co\.uk|ca|de|fr|in|jp|com\.au|es|it)$/i;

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
    return Response.json({ error: 'Only https://pin.it/ short links can be resolved.' }, { status: 400, headers: corsHeaders });
  }

  // Follow at most 4 HTTP redirects using HEAD (zero HTML scraping)
  let nextUrl = current.toString();
  for (let i = 0; i < 4; i++) {
    const res = await fetch(nextUrl, { method: 'HEAD', redirect: 'manual' });
    const loc = res.headers.get('location');
    if (!loc) break;
    const resolved = new URL(loc, nextUrl);
    if (resolved.protocol !== 'https:') break;
    nextUrl = resolved.toString();
    if (PINTEREST_HOST_REGEX.test(resolved.hostname)) {
      // Strip tracking/invite query params and return clean canonical path
      const canonical = `https://www.pinterest.com${resolved.pathname.replace(/\/?$/, '/')}`;
      return Response.json({ ok: true, canonicalUrl: canonical }, { headers: corsHeaders });
    }
  }

  return Response.json(
    { error: 'Could not resolve short link to an official pinterest.com URL.' },
    { status: 422, headers: corsHeaders }
  );
});
