// Minimal geometric list-comparison icon: two clean rows with check mark on forest green.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function roundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(x - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (hh - r), 0);
  return dx * dx + dy * dy <= r * r;
}

function segDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  const dx = px - (x1 + t * vx);
  const dy = py - (y1 + t * vy);
  return Math.hypot(dx, dy);
}

mkdirSync('icons', { recursive: true });
const bg = [0x34, 0x57, 0x47];
const fg = [0xf5, 0xf3, 0xec];

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const samples = 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let hit = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / n;
          const v = (y + (sy + 0.5) / samples) / n;
          // Left card: 3 horizontal list bars
          const leftBar1 = roundRect(u, v, 0.30, 0.30, 0.13, 0.032, 0.025);
          const leftBar2 = roundRect(u, v, 0.30, 0.45, 0.13, 0.032, 0.025);
          const leftBar3 = roundRect(u, v, 0.27, 0.60, 0.10, 0.032, 0.025);
          // Center subtle vertical hairline
          const divider = roundRect(u, v, 0.50, 0.45, 0.011, 0.23, 0.01);
          // Right card: 2 bars + crisp checkmark badge
          const rightBar1 = roundRect(u, v, 0.70, 0.30, 0.13, 0.032, 0.025);
          const rightBar2 = roundRect(u, v, 0.70, 0.45, 0.13, 0.032, 0.025);
          const check1 = segDist(u, v, 0.59, 0.61, 0.655, 0.68) <= 0.033;
          const check2 = segDist(u, v, 0.655, 0.68, 0.79, 0.545) <= 0.033;
          if (leftBar1 || leftBar2 || leftBar3 || divider || rightBar1 || rightBar2 || check1 || check2) {
            hit++;
          }
        }
      }
      const alpha = hit / (samples * samples);
      const offset = y * (n * 3 + 1) + 1 + x * 3;
      data[offset] = Math.round(bg[0] + (fg[0] - bg[0]) * alpha);
      data[offset + 1] = Math.round(bg[1] + (fg[1] - bg[1]) * alpha);
      data[offset + 2] = Math.round(bg[2] + (fg[2] - bg[2]) * alpha);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
