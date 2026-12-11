/**
 * Username + Password validation and local rate-limiting utilities.
 * Enforces unique case-insensitive usernames (3-24 chars: letters, digits, underscores)
 * and optional recovery email validation without exposing plaintext secrets.
 */

const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(raw: string): {
  valid: boolean;
  displayUsername: string;
  normalized: string;
  error?: string;
} {
  const cleaned = raw.trim().replace(/^@+/, '');
  const normalized = cleaned.toLowerCase();
  if (!cleaned) {
    return { valid: false, displayUsername: '', normalized: '', error: 'Username is required.' };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      displayUsername: cleaned,
      normalized,
      error: 'Username must be 3–24 characters using only letters, numbers, and underscores (_).',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      displayUsername: cleaned,
      normalized,
      error: 'That username is reserved. Please choose another.',
    };
  }
  return { valid: true, displayUsername: cleaned, normalized };
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { valid: true };
}

export function validateOptionalRecoveryEmail(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return { valid: true, normalized: undefined };
  if (!EMAIL_REGEX.test(cleaned) || cleaned.endsWith('@users.duo.internal')) {
    return { valid: false, error: 'Enter a valid recovery email address or leave it blank.' };
  }
  return { valid: true, normalized: cleaned };
}

// Local-mode brute-force login rate limiter (mirrors server-side auth_login_attempts: 5 fails / 15 min)
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const localFailedAttempts = new Map<string, number[]>();

export function checkLocalLoginRateLimit(usernameNormalized: string): {
  allowed: boolean;
  retryAfterMinutes: number;
} {
  const now = Date.now();
  const attempts = (localFailedAttempts.get(usernameNormalized) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  localFailedAttempts.set(usernameNormalized, attempts);
  if (attempts.length >= MAX_FAILED_ATTEMPTS) {
    const oldest = attempts[0];
    const retryAfterMinutes = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 60000));
    return { allowed: false, retryAfterMinutes };
  }
  return { allowed: true, retryAfterMinutes: 0 };
}

export function recordLocalLoginAttempt(usernameNormalized: string, succeeded: boolean): void {
  if (succeeded) {
    localFailedAttempts.delete(usernameNormalized);
    return;
  }
  const now = Date.now();
  const attempts = (localFailedAttempts.get(usernameNormalized) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  attempts.push(now);
  localFailedAttempts.set(usernameNormalized, attempts);
}

export function resetLocalLoginRateLimits(): void {
  localFailedAttempts.clear();
}
