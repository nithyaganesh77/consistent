import { supabase } from '@/lib/supabase';
import { generateId } from '@/lib/utils';

export const PRIVATE_MEDIA_BUCKET = 'private-user-media';
export const MAX_STORAGE_BUDGET_BYTES = 500 * 1024 * 1024; // 500 MB soft budget
export const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
]);

export function validatePrivateMediaFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return {
      valid: false,
      error: 'Unsupported file type. Allowed: JPEG, PNG, WebP images; MP4/WebM videos; WebM/MP4/OGG voice notes.',
    };
  }
  if (file.size > MAX_SINGLE_FILE_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 25 MB limit. For longer videos, save a YouTube link to stay within the free-tier budget.',
    };
  }
  return { valid: true };
}

/**
 * Uploads a private user file to `<userId>/<folder>/<uuid>.<ext>` in Supabase Storage.
 * Returns the storage path (never a public URL).
 */
export async function uploadPrivateMedia(
  userId: string,
  folder: 'motivation' | 'vision' | 'wakeup' | 'future-me',
  file: Blob,
  mimeType: string
): Promise<{ storagePath: string; sizeBytes: number }> {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error(`Unsupported MIME type: ${mimeType}`);
  }
  if (file.size > MAX_SINGLE_FILE_BYTES) {
    throw new Error('File exceeds the 25 MB single-file limit.');
  }

  // Verify user's private storage budget before uploading
  const { data: usedBytes } = await supabase.rpc('get_my_storage_usage_bytes');
  if (typeof usedBytes === 'number' && usedBytes + file.size > MAX_STORAGE_BUDGET_BYTES) {
    throw new Error('Private media budget (500 MB) reached. Remove old items or use external links.');
  }

  const ext = mimeType.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') || 'bin';
  const storagePath = `${userId}/${folder}/${generateId('media')}.${ext}`;

  const { error } = await supabase.storage
    .from(PRIVATE_MEDIA_BUCKET)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '3600',
    });

  if (error) {
    throw new Error(error.message);
  }

  return { storagePath, sizeBytes: file.size };
}

/**
 * Generates an expiring signed URL (default 15 minutes) for an owner-only private media object.
 */
export async function getExpiringSignedMediaUrl(
  storagePath: string,
  expiresInSeconds = 900
): Promise<string | null> {
  if (!supabase || !storagePath) return null;
  const { data, error } = await supabase.storage
    .from(PRIVATE_MEDIA_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function deletePrivateMedia(storagePath: string): Promise<void> {
  if (!supabase || !storagePath) return;
  await supabase.storage.from(PRIVATE_MEDIA_BUCKET).remove([storagePath]);
}

export async function fetchCloudStorageUsageBytes(): Promise<number | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_my_storage_usage_bytes');
  if (error || typeof data !== 'number') return null;
  return data;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mime = header.match(/data:([^;]+)/)?.[1] || 'application/octet-stream';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Uploads private media to Supabase Storage when configured (returning storagePath + expiring signed URL),
 * or falls back cleanly to a local Data URL in offline/local development mode.
 */
export async function uploadMediaWithFallback(
  userId: string,
  folder: 'motivation' | 'vision' | 'wakeup' | 'future-me',
  fileOrBlob: Blob,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<{ storagePath?: string; previewUrl: string; sizeBytes: number }> {
  onProgress?.(20);
  if (supabase && typeof navigator !== 'undefined' && navigator.onLine) {
    const uploaded = await uploadPrivateMedia(userId, folder, fileOrBlob, mimeType);
    onProgress?.(80);
    const signedUrl = await getExpiringSignedMediaUrl(uploaded.storagePath);
    onProgress?.(100);
    return {
      storagePath: uploaded.storagePath,
      previewUrl: signedUrl || URL.createObjectURL(fileOrBlob),
      sizeBytes: uploaded.sizeBytes,
    };
  }

  const previewUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not encode file'));
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(fileOrBlob);
  });
  onProgress?.(100);
  return { previewUrl, sizeBytes: fileOrBlob.size };
}
