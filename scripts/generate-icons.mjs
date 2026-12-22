import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');
mkdirSync(iconsDir, { recursive: true });

// CRC32 lookup table for valid PNG chunk checksums
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function inRoundedRect(nx, ny, x0, y0, x1, y1, r) {
  if (nx < x0 || nx > x1 || ny < y0 || ny > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x1 - r, nx));
  const cy = Math.max(y0 + r, Math.min(y1 - r, ny));
  const dx = nx - cx;
  const dy = ny - cy;
  return dx * dx + dy * dy <= r * r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

// Evaluates normalized [0..1]x[0..1] icon artwork matching public/icons/icon.svg
function samplePixel(nx, ny) {
  if (!inRoundedRect(nx, ny, 0.02, 0.02, 0.98, 0.98, 0.22)) {
    return [0, 0, 0, 0];
  }

  // Emerald gradient background (#10B981 -> #059669)
  const t = Math.min(1, Math.max(0, (nx + ny) * 0.5));
  let r = Math.round(16 * (1 - t) + 5 * t);
  let g = Math.round(185 * (1 - t) + 150 * t);
  let b = Math.round(129 * (1 - t) + 105 * t);

  // Train cab body outline & dark emerald interior
  const outerBody = inRoundedRect(nx, ny, 0.23, 0.17, 0.77, 0.71, 0.11);
  const innerBody = inRoundedRect(nx, ny, 0.285, 0.225, 0.715, 0.655, 0.065);
  if (outerBody && !innerBody) {
    return [255, 255, 255, 255];
  }
  if (innerBody) {
    r = Math.round(r * 0.72 + 4 * 0.28);
    g = Math.round(g * 0.72 + 120 * 0.28);
    b = Math.round(b * 0.72 + 87 * 0.28);
  }

  // Windshield window
  if (inRoundedRect(nx, ny, 0.32, 0.27, 0.68, 0.44, 0.045)) {
    return [255, 255, 255, 255];
  }

  // Headlights
  if (Math.hypot(nx - 0.38, ny - 0.57) <= 0.048 || Math.hypot(nx - 0.62, ny - 0.57) <= 0.048) {
    return [255, 255, 255, 255];
  }

  // Rails & tie bar at bottom
  if (
    distToSegment(nx, ny, 0.34, 0.71, 0.24, 0.85) <= 0.028 ||
    distToSegment(nx, ny, 0.66, 0.71, 0.76, 0.85) <= 0.028 ||
    distToSegment(nx, ny, 0.28, 0.79, 0.72, 0.79) <= 0.022
  ) {
    return [255, 255, 255, 255];
  }

  return [r, g, b, 255];
}

function renderIconPng(size) {
  const samples = 4; // 4x4 supersampling anti-aliasing
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * (1 + size * 4);
    raw[rowOffset] = 0; // Filter type 0 (None)
    for (let x = 0; x < size; x += 1) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [pr, pg, pb, pa] = samplePixel(nx, ny);
          sr += pr * (pa / 255);
          sg += pg * (pa / 255);
          sb += pb * (pa / 255);
          sa += pa;
        }
      }
      const totalSamples = samples * samples;
      const outA = Math.round(sa / totalSamples);
      const alphaNorm = sa / 255;
      const outR = alphaNorm > 0 ? Math.min(255, Math.round(sr / alphaNorm)) : 0;
      const outG = alphaNorm > 0 ? Math.min(255, Math.round(sg / alphaNorm)) : 0;
      const outB = alphaNorm > 0 ? Math.min(255, Math.round(sb / alphaNorm)) : 0;

      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = outR;
      raw[pxOffset + 1] = outG;
      raw[pxOffset + 2] = outB;
      raw[pxOffset + 3] = outA;
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  const out = resolve(iconsDir, `icon-${size}.png`);
  writeFileSync(out, renderIconPng(size));
  console.log(`Generated ${out}`);
}
