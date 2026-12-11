#!/usr/bin/env node
/**
 * Zero-dependency original PNG icon generator for DUO — Rise Together.
 * Generates 192x192, 512x512, 512x512 maskable, and 180x180 Apple touch icons
 * with obsidian-indigo gradient backdrop, emerald + electric purple interlocking DUO rings,
 * and rising emerald summit chevron.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // no filter
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  buf[idx] = Math.round(buf[idx] * (1 - a) + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * (1 - a) + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * (1 - a) + b * a);
  buf[idx + 3] = 255;
}

function renderDuoIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.72 : 0.92;
  const cx = size / 2;
  const cy = size / 2;

  const leftCx = cx - size * 0.145 * scale;
  const rightCx = cx + size * 0.145 * scale;
  const ringCy = cy + size * 0.04 * scale;
  const ringR = size * 0.21 * scale;
  const ringThick = size * 0.055 * scale;

  const chevTipY = cy - size * 0.28 * scale;
  const chevBaseY = cy - size * 0.13 * scale;
  const chevHalfW = size * 0.11 * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const t = (x + y) / (2 * size);
      // Deep obsidian -> midnight indigo gradient
      rgba[idx] = Math.round(9 + t * 21);
      rgba[idx + 1] = Math.round(9 + t * 18);
      rgba[idx + 2] = Math.round(13 + t * 52);
      rgba[idx + 3] = 255;

      // Subtle emerald glow upper-left, purple glow lower-right
      const dLeft = Math.hypot(x - leftCx, y - ringCy);
      const dRight = Math.hypot(x - rightCx, y - ringCy);

      const glowL = Math.max(0, 1 - dLeft / (size * 0.45)) * 0.18;
      const glowR = Math.max(0, 1 - dRight / (size * 0.45)) * 0.18;
      if (glowL > 0) blendPixel(rgba, idx, 16, 185, 129, glowL);
      if (glowR > 0) blendPixel(rgba, idx, 168, 85, 247, glowR);

      // Left Emerald Ring
      const distL = Math.abs(dLeft - ringR);
      if (distL < ringThick / 2 + 1) {
        const aa = Math.max(0, Math.min(1, ringThick / 2 + 0.8 - distL));
        blendPixel(rgba, idx, 16, 200, 138, aa);
      }

      // Right Electric Purple Ring
      const distR = Math.abs(dRight - ringR);
      if (distR < ringThick / 2 + 1) {
        const aa = Math.max(0, Math.min(1, ringThick / 2 + 0.8 - distR));
        blendPixel(rgba, idx, 176, 98, 252, aa);
      }

      // Rising Crest Chevron above intersection
      if (y >= chevTipY && y <= chevBaseY) {
        const progress = (y - chevTipY) / Math.max(1, chevBaseY - chevTipY);
        const halfSpan = progress * chevHalfW;
        const innerSpan = Math.max(0, (progress - 0.38) * chevHalfW);
        const dx = Math.abs(x - cx);
        if (dx <= halfSpan && dx >= innerSpan) {
          blendPixel(rgba, idx, 52, 211, 153, 0.96);
        }
      }
    }
  }

  return encodePng(size, size, rgba);
}

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'icon-maskable-512.png', size: 512, maskable: true },
  { name: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const t of targets) {
  const png = renderDuoIcon(t.size, t.maskable);
  const full = path.join(outDir, t.name);
  fs.writeFileSync(full, png);
  console.log(`Generated ${t.name} (${t.size}x${t.size}, ${png.length} bytes)`);
}
