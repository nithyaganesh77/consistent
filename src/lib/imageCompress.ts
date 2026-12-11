/**
 * Client-side canvas image compression to keep personal media well within
 * the 500 MB free-tier storage budget.
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1280,
  quality = 0.78
): Promise<{ dataUrl: string; sizeBytes: number; mimeType: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (JPEG, PNG, WebP) are supported.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Source image exceeds 15 MB limit.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = bitmapUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.round(img.width * scale);
    const height = Math.round(img.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = 'image/webp';
    let dataUrl = canvas.toDataURL(mimeType, quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const base64Len = dataUrl.split(',')[1]?.length ?? 0;
    const sizeBytes = Math.round((base64Len * 3) / 4);
    if (sizeBytes > 2 * 1024 * 1024) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    }
    const finalBytes = Math.round(((dataUrl.split(',')[1]?.length ?? 0) * 3) / 4);
    return { dataUrl, sizeBytes: finalBytes, mimeType: dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
