/**
 * Strict URL allowlisting for official Pinterest widgets & privacy-enhanced YouTube embeds.
 * Rejects javascript:, data:, arbitrary domains, and raw HTML/script payloads.
 */

const PINTEREST_HOST_REGEX = /^(?:[a-z]{2}\.|www\.)?pinterest\.(?:com|co\.uk|ca|de|fr|in|jp|com\.au|es|it)$/i;

export function validatePinterestPinUrl(raw: string): {
  valid: boolean;
  canonicalUrl?: string;
  pinId?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, error: 'Please paste a Pinterest Pin URL.' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid https:// Pinterest URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS Pinterest URLs are permitted.' };
  }

  if (parsed.hostname.toLowerCase() === 'pin.it') {
    return {
      valid: false,
      error: 'Short pin.it links cannot be embedded directly by Pinterest’s official widget. Open it in your browser and paste the full pinterest.com/pin/... URL.',
    };
  }

  if (!PINTEREST_HOST_REGEX.test(parsed.hostname)) {
    return { valid: false, error: 'URL must belong to an official Pinterest domain (pinterest.com).' };
  }

  const match = parsed.pathname.match(/^\/pin\/([A-Za-z0-9_-]{4,64})\/?/);
  if (!match) {
    return {
      valid: false,
      error: 'Pin URL must look like https://www.pinterest.com/pin/1234567890/',
    };
  }

  const pinId = match[1];
  return {
    valid: true,
    pinId,
    canonicalUrl: `https://www.pinterest.com/pin/${pinId}/`,
  };
}

export function validatePinterestBoardUrl(raw: string): {
  valid: boolean;
  canonicalUrl?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, error: 'Please paste a public Pinterest Board URL.' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid https:// Pinterest Board URL.' };
  }

  if (parsed.protocol !== 'https:' || !PINTEREST_HOST_REGEX.test(parsed.hostname)) {
    return { valid: false, error: 'Board URL must use HTTPS on pinterest.com.' };
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2 || segments[0] === 'pin' || segments[0] === 'search') {
    return {
      valid: false,
      error: 'Board URL must look like https://www.pinterest.com/username/board-name/',
    };
  }

  const safeUser = segments[0].replace(/[^A-Za-z0-9_.-]/g, '');
  const safeBoard = segments[1].replace(/[^A-Za-z0-9_%-]/g, '');
  if (!safeUser || !safeBoard) {
    return { valid: false, error: 'Invalid Pinterest board path.' };
  }

  return {
    valid: true,
    canonicalUrl: `https://www.pinterest.com/${safeUser}/${safeBoard}/`,
  };
}

export function validateYouTubeUrl(raw: string): {
  valid: boolean;
  videoId?: string;
  embedUrl?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, error: 'Enter a YouTube URL.' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS YouTube links are allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  let videoId: string | null = null;

  if (host === 'youtu.be') {
    videoId = parsed.pathname.slice(1).split('/')[0] || null;
  } else if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] || null;
    }
  }

  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return { valid: false, error: 'Could not extract a valid 11-character YouTube video ID.' };
  }

  return {
    valid: true,
    videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
  };
}

export function buildPinterestSearchUrl(query: string): string {
  return `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`;
}

export type ClassifiedPinterestUrl =
  | { valid: true; kind: 'pin'; canonicalUrl: string; pinId: string }
  | { valid: true; kind: 'board'; canonicalUrl: string; suggestedTitle: string }
  | { valid: false; isShortLink?: boolean; shortUrl?: string; error: string };

/**
 * Unified validator that accepts either an individual Pinterest Pin URL
 * or a public Pinterest Board URL, strips tracking/invite query params,
 * and rejects non-Pinterest / unsafe schemes.
 */
export function classifyPinterestUrl(raw: string): ClassifiedPinterestUrl {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste a Pinterest Pin or public Board URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid https:// Pinterest URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS Pinterest URLs are permitted.' };
  }

  if (parsed.hostname.toLowerCase() === 'pin.it') {
    return {
      valid: false,
      isShortLink: true,
      shortUrl: trimmed,
      error:
        'Short pin.it links redirect to a full Pinterest URL. Click "Resolve link" or open it once in Pinterest and paste the canonical https://www.pinterest.com/... URL.',
    };
  }

  // Try Pin first
  const pinCheck = validatePinterestPinUrl(trimmed);
  if (pinCheck.valid && pinCheck.canonicalUrl && pinCheck.pinId) {
    return {
      valid: true,
      kind: 'pin',
      canonicalUrl: pinCheck.canonicalUrl,
      pinId: pinCheck.pinId,
    };
  }

  // Try public Board next
  const boardCheck = validatePinterestBoardUrl(trimmed);
  if (boardCheck.valid && boardCheck.canonicalUrl) {
    const segs = new URL(boardCheck.canonicalUrl).pathname.split('/').filter(Boolean);
    const rawBoardSlug = decodeURIComponent(segs[1] || 'Motivation Board');
    const suggestedTitle = rawBoardSlug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    return {
      valid: true,
      kind: 'board',
      canonicalUrl: boardCheck.canonicalUrl,
      suggestedTitle,
    };
  }

  return {
    valid: false,
    error:
      'Enter a valid Pinterest Pin URL (pinterest.com/pin/...) or public Board URL (pinterest.com/username/board-name/).',
  };
}

