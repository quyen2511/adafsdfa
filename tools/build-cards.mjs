/**
 * Builds client/public/textures/cards.webp, the 52 card faces in one atlas (10 columns, 6 rows).
 * Court portraits: vector-playing-cards by Byron Knoll (public domain), https://github.com/hayeah/playing-cards-assets
 * Usage: node tools/build-cards.mjs <path to svg-cards folder>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const src = process.argv[2];
const W = 408, H = 570, COLS = 10, ROWS = 6;
const suits = { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' };
const uri = (type, buf) => `data:${type};base64,${buf.toString('base64')}`;
const courts = {};
for (const [s, suit] of Object.entries(suits)) for (const [r, name] of [['J', 'jack'], ['Q', 'queen'], ['K', 'king']]) {
  courts[r + s] = uri('image/svg+xml', readFileSync(join(src, `${name}_of_${suit}.svg`)));
}
const font = uri('font/woff2', readFileSync('node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2'));

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const out = await page.evaluate(async ({ courts, font, W, H, COLS, ROWS }) => {
  const face = new FontFace('Index', `url(${font})`);
  await face.load(); document.fonts.add(face);
  const canvas = Object.assign(document.createElement('canvas'), { width: W * COLS, height: H * ROWS });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fbf8f0'; g.fillRect(0, 0, canvas.width, canvas.height);
  // Suit shapes in a unit box centred on 0,0.
  const suit = (s, x, y, size, flip = false) => {
    g.save(); g.translate(x, y); if (flip) g.rotate(Math.PI); g.scale(size / 100, size / 100);
    g.fillStyle = s === 'h' || s === 'd' ? '#c3131f' : '#15151a';
    const p = new Path2D({
      h: 'M0 48C-14 26-46 8-46-18C-46-36-33-46-21-46C-11-46-3-40 0-30C3-40 11-46 21-46C33-46 46-36 46-18C46 8 14 26 0 48Z',
      d: 'M0-50C9-32 24-14 38 0C24 14 9 32 0 50C-9 32-24 14-38 0C-24-14-9-32 0-50Z',
      s: 'M0-50C12-28 46-12 46 14C46 28 36 37 24 37C15 37 8 33 4 26C5 38 9 45 16 50H-16C-9 45-5 38-4 26C-8 33-15 37-24 37C-36 37-46 28-46 14C-46-12-12-28 0-50Z',
      c: 'M0-50C14-50 24-40 24-27C24-20 21-14 16-9C32-14 48-4 48 13C48 27 37 36 25 36C16 36 8 32 4 24C5 38 9 45 16 50H-16C-9 45-5 38-4 24C-8 32-16 36-25 36C-37 36-48 27-48 13C-48-4-32-14-16-9C-21-14-24-20-24-27C-24-40-14-50 0-50Z',
    }[s]);
    g.fill(p); g.restore();
  };
  const L = 0.385, C = 0.56, R = 0.735; // pips sit right of centre to leave room for the big index
  const col = { L, C, R };
  const layout = {
    2: ['C0', 'C6'], 3: ['C0', 'C3', 'C6'], 4: ['L0', 'R0', 'L6', 'R6'], 5: ['L0', 'R0', 'C3', 'L6', 'R6'],
    6: ['L0', 'R0', 'L3', 'R3', 'L6', 'R6'], 7: ['L0', 'R0', 'C1.5', 'L3', 'R3', 'L6', 'R6'],
    8: ['L0', 'R0', 'C1.5', 'L3', 'R3', 'C4.5', 'L6', 'R6'], 9: ['L0', 'R0', 'L2', 'R2', 'C3', 'L4', 'R4', 'L6', 'R6'],
    T: ['L0', 'R0', 'C1', 'L2', 'R2', 'L4', 'R4', 'C5', 'L6', 'R6'],
  };
  let i = 0;
  for (const s of 'cdhs') for (const r of '23456789TJQKA') {
    const x0 = (i % COLS) * W, y0 = Math.floor(i / COLS) * H; i++;
    g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip(); g.translate(x0, y0);
    const red = s === 'h' || s === 'd';
    if (courts[r + s]) {
      const img = new Image(); img.src = courts[r + s]; await img.decode();
      // Crop the framed portrait out of the original card.
      const big = Object.assign(document.createElement('canvas'), { width: 1200, height: Math.round(1200 * 242.667 / 167.087) });
      big.getContext('2d').drawImage(img, 0, 0, big.width, big.height);
      const cx = 0.15, cy = 0.085, cw = 1 - 2 * cx, ch = 1 - 2 * cy;
      g.save(); g.globalCompositeOperation = 'multiply';
      const dx = W * 0.29, dw = W * 0.555, dh = H * 0.74, dy = H * 0.13;
      g.drawImage(big, big.width * cx, big.height * cy, big.width * cw, big.height * ch, dx, dy, dw, dh);
      g.restore();
      g.strokeStyle = '#2b3f7a'; g.lineWidth = 3; g.strokeRect(dx - 3, dy - 3, dw + 6, dh + 6);
    } else if (r === 'A') {
      suit(s, W * 0.56, H * 0.53, W * 0.5);
    } else {
      for (const p of layout[r]) {
        const t = Number(p.slice(1)) / 6;
        suit(s, W * col[p[0]], H * (0.13 + 0.74 * t), W * 0.158, t > 0.5);
      }
    }
    for (const turn of [0, 1]) {
      g.save();
      if (turn) { g.translate(W, H); g.rotate(Math.PI); }
      const k = turn ? 0.5 : 1; // jumbo index top left, smaller one bottom right
      g.fillStyle = red ? '#c3131f' : '#15151a';
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `${150 * k}px Index`;
      const label = r === 'T' ? '10' : r;
      const m = g.measureText(label), max = 100 * k;
      const cx = 64 * k + (turn ? 6 : 4);
      g.save(); g.translate(cx, 122 * k + 6); g.scale(Math.min(1, max / m.width), 1);
      g.lineWidth = 14 * k; g.strokeStyle = '#fbf8f0'; g.lineJoin = 'round'; g.strokeText(label, 0, 0); g.fillText(label, 0, 0);
      g.restore();
      suit(s, cx, 180 * k + 6, 84 * k);
      g.restore();
    }
    g.restore();
  }
  return canvas.toDataURL('image/webp', 0.9);
}, { courts, font, W, H, COLS, ROWS });
writeFileSync('client/public/textures/cards.webp', Buffer.from(out.split(',')[1], 'base64'));
await browser.close();
