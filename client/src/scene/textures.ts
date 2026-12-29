import * as THREE from 'three';
import { DENOMS } from './chipField';
import type { Layout } from './layout';

/** All surfaces are generated here, so nothing is fetched except the card atlas. */
type G = CanvasRenderingContext2D;
const canvas = (w: number, h: number, draw: (g: G) => void) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d')!);
  return c;
};
const texture = (c: HTMLCanvasElement, color: boolean, repeat = 1) => {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
};
function random(seed: number) { // mulberry32: same look on every load
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Tileable value noise with `cells` cells across the unit square. */
function noise(cells: number, seed: number) {
  const r = random(seed), v = Float32Array.from({ length: cells * cells }, r);
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    x = ((x % 1) + 1) % 1 * cells; y = ((y % 1) + 1) % 1 * cells;
    const xi = Math.floor(x) % cells, yi = Math.floor(y) % cells, fx = s(x - Math.floor(x)), fy = s(y - Math.floor(y));
    const a = v[yi * cells + xi]!, b = v[yi * cells + ((xi + 1) % cells)]!, c = v[((yi + 1) % cells) * cells + xi]!, d = v[((yi + 1) % cells) * cells + ((xi + 1) % cells)]!;
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
}
/** Normal map from a tileable height field. */
function normals(size: number, height: Float32Array, strength: number) {
  return canvas(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const h = (i: number, j: number) => height[((j + size) % size) * size + ((i + size) % size)]!;
      const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = 1 / Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
      img.data[k] = (dx * l * 0.5 + 0.5) * 255; img.data[k + 1] = (dy * l * 0.5 + 0.5) * 255; img.data[k + 2] = (l * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
const field = (size: number, f: (x: number, y: number) => number) => {
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[y * size + x] = f(x / size, y / size);
  return out;
};
const paint = (size: number, f: (x: number, y: number) => [number, number, number]) => canvas(size, size, (g) => {
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gr, b] = f(x / size, y / size), k = (y * size + x) * 4;
    img.data[k] = r; img.data[k + 1] = gr; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
});
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t) as [number, number, number];

export function feltNormal() {
  const size = 512, r = random(7);
  const c = canvas(size, size, (g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 14000; i++) { // short crossed wool fibres
      const x = r() * size, y = r() * size, a = r() * Math.PI, l = 3 + r() * 8;
      g.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.22)';
      g.lineWidth = 0.6 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
  const d = c.getContext('2d')!.getImageData(0, 0, size, size).data;
  return texture(normals(size, Float32Array.from({ length: size * size }, (_, i) => d[i * 4]! / 255), 2.2), false);
}

export function suitPath(g: G, x: number, y: number, size: number, suit: 'c' | 'd' | 'h' | 's') {
  const p = { h: 'M0 48C-14 26-46 8-46-18C-46-36-33-46-21-46C-11-46-3-40 0-30C3-40 11-46 21-46C33-46 46-36 46-18C46 8 14 26 0 48Z', d: 'M0-50C9-32 24-14 38 0C24 14 9 32 0 50C-9 32-24 14-38 0C-24-14-9-32 0-50Z', s: 'M0-50C12-28 46-12 46 14C46 28 36 37 24 37C15 37 8 33 4 26C5 38 9 45 16 50H-16C-9 45-5 38-4 26C-8 33-15 37-24 37C-36 37-46 28-46 14C-46-12-12-28 0-50Z', c: 'M0-50C14-50 24-40 24-27C24-20 21-14 16-9C32-14 48-4 48 13C48 27 37 36 25 36C16 36 8 32 4 24C5 38 9 45 16 50H-16C-9 45-5 38-4 24C-8 32-16 36-25 36C-37 36-48 27-48 13C-48-4-32-14-16-9C-21-14-24-20-24-27C-24-40-14-50 0-50Z' }[suit];
  g.save(); g.translate(x, y); g.scale(size / 100, size / 100); g.fill(new Path2D(p)); g.restore();
}

/** Printed cloth covering the felt's bounding box: colour variation, betting line, board boxes, logo. */
export function feltPrint(l: Layout) {
  const W = l.portrait ? l.radius * 2 : (l.straight + l.radius) * 2, H = l.portrait ? (l.straight + l.radius) * 2 : l.radius * 2;
  const s = 2048 / Math.max(W, H);
  const n1 = noise(6, 3), n2 = noise(48, 4), r = random(9);
  const c = canvas(Math.round(W * s), Math.round(H * s), (g) => {
    const grad = g.createRadialGradient(W * s / 2, H * s / 2, 0, W * s / 2, H * s / 2, Math.max(W, H) * s * 0.55);
    grad.addColorStop(0, '#12704f'); grad.addColorStop(0.6, '#0c5a40'); grad.addColorStop(1, '#07402d');
    g.fillStyle = grad; g.fillRect(0, 0, W * s, H * s);
    for (let i = 0; i < 26000; i++) {
      const x = r(), y = r(), v = n1(x, y) * 0.6 + n2(x, y) * 0.4;
      g.fillStyle = v > 0.5 ? `rgba(190,255,220,${(v - 0.5) * 0.1})` : `rgba(0,20,12,${(0.5 - v) * 0.22})`;
      g.fillRect(x * W * s, y * H * s, 3 + r() * 9, 1 + r() * 2);
    }
    g.translate(W * s / 2, H * s / 2); g.scale(s, s);
    const track = (inset: number) => {
      const R = l.radius - inset, a = l.straight;
      g.beginPath();
      if (l.portrait) { g.arc(0, -a, R, Math.PI, 0); g.arc(0, a, R, 0, Math.PI); } else { g.arc(a, 0, R, -Math.PI / 2, Math.PI / 2); g.arc(-a, 0, R, Math.PI / 2, -Math.PI / 2); }
      g.closePath();
    };
    g.strokeStyle = 'rgba(232,200,130,.62)'; g.lineWidth = 0.032; track(1.33); g.stroke();
    g.strokeStyle = 'rgba(232,200,130,.28)'; g.lineWidth = 0.013; track(1.41); g.stroke();
    const w = 0.63 * l.boardScale, h = 0.88 * l.boardScale, step = w + l.boardGap;
    g.lineWidth = 0.014; g.strokeStyle = 'rgba(232,200,130,.3)';
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.roundRect(l.board[0] + i * step - w / 2, l.board[1] - h / 2, w, h, 0.07); g.stroke(); }
    const y = h / 2 + 0.3;
    g.fillStyle = 'rgba(232,200,130,.55)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '0.24px Marcellus, serif'; (g as G & { letterSpacing: string }).letterSpacing = '0.07px';
    g.fillText("TEXAS HOLD'EM", 0.03, y);
    (['s', 'h', 'c', 'd'] as const).forEach((k, i) => suitPath(g, (i < 2 ? -1 : 1) * (1.72 + (i % 2) * 0.26), y - 0.01, 0.16, k));
  });
  const t = texture(c, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function wood() {
  const a = noise(4, 21), b = noise(16, 22), f = noise(128, 23);
  const grain = (x: number, y: number) => {
    const rings = Math.sin((y * 9 + a(x, y) * 2.4 + b(x * 0.5, y) * 0.5) * Math.PI * 2) * 0.5 + 0.5;
    return rings * 0.55 + f(x * 0.12, y * 2) * 0.45;
  };
  const color = paint(512, (x, y) => mix([38, 17, 9], [120, 66, 34], grain(x, y) ** 1.3));
  return { map: texture(color, true), normalMap: texture(normals(512, field(512, grain), 1.2), false) };
}

export function leatherNormal() {
  const cells = 34, r = random(31), pts = Array.from({ length: cells * cells }, () => [r(), r()] as const);
  const height = field(512, (x, y) => { // cracks between pebbles, from the two nearest cell points
    const cx = Math.floor(x * cells), cy = Math.floor(y * cells);
    let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)]!;
      const d = Math.hypot(cx + i + p[0] - x * cells, cy + j + p[1] - y * cells);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return Math.min(1, (d2 - d1) * 2.6);
  });
  return texture(normals(512, height, 1.1), false);
}

export function carpet() {
  const n = noise(8, 41), f = noise(200, 42);
  return texture(canvas(512, 512, (g) => {
    g.drawImage(paint(512, (x, y) => mix([26, 14, 15], [44, 22, 22], n(x, y) * 0.4 + f(x, y) * 0.6)), 0, 0);
    g.strokeStyle = 'rgba(190,140,80,.2)'; g.lineWidth = 3; // art deco lattice
    for (const [x, y] of [[0, 0], [512, 0], [0, 512], [512, 512], [256, 256]] as const) {
      for (const k of [70, 120, 181]) { g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k, y); g.lineTo(x, y + k); g.lineTo(x - k, y); g.closePath(); g.stroke(); }
    }
  }), true, 9);
}

export const CHIP_COLORS: Record<number, [body: string, spot: string, ink: string]> = {
  1: ['#e9e4d6', '#31589c', '#28324a'], 5: ['#b3161f', '#f4ead7', '#8d0f18'], 25: ['#137a48', '#f4ead7', '#0c5a34'],
  100: ['#1b1b20', '#e9dcc0', '#1b1b20'], 500: ['#5b2a86', '#f0d9ff', '#4a1f70'], 1000: ['#d79a1e', '#3a1c0a', '#7a4b08'],
};
/** Top face in the upper square of the texture, edge band in the strip below it. */
export function chipTexture(denom: (typeof DENOMS)[number]) {
  const S = 512, B = 96, [body, spot, ink] = CHIP_COLORS[denom]!;
  const t = texture(canvas(S, S + B, (g) => {
    g.fillStyle = body; g.fillRect(0, 0, S, S + B);
    g.save(); g.translate(S / 2, S / 2);
    for (let i = 0; i < 6; i++) { // moulded edge spots
      g.save(); g.rotate((i * Math.PI) / 3);
      g.fillStyle = spot; g.beginPath(); g.arc(0, 0, S / 2, -0.17, 0.17); g.arc(0, 0, S * 0.375, 0.17, -0.17, true); g.fill();
      g.fillStyle = body; g.beginPath(); g.arc(0, 0, S / 2, -0.045, 0.045); g.arc(0, 0, S * 0.36, 0.045, -0.045, true); g.fill();
      g.restore();
    }
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(0, 0, S * 0.365, 0, 7); g.stroke();
    g.fillStyle = '#f3ecdc'; g.beginPath(); g.arc(0, 0, S * 0.3, 0, 7); g.fill();
    g.lineWidth = 7; g.strokeStyle = ink; g.beginPath(); g.arc(0, 0, S * 0.275, 0, 7); g.stroke();
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${denom >= 1000 ? 112 : denom >= 100 ? 138 : 170}px "Figtree Variable", sans-serif`;
    g.fillText(String(denom), 0, 10);
    g.restore();
    for (let i = 0; i < 6; i++) {
      const x = ((i * 60) / 360) * S;
      for (const o of [0, S]) { g.fillStyle = spot; g.fillRect(x - 0.17 / 6.283 * S + o, S, (0.34 / 6.283) * S, B); g.fillStyle = body; g.fillRect(x - 0.045 / 6.283 * S + o, S, (0.09 / 6.283) * S, B); }
    }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, S, S, 6); g.fillRect(0, S + B - 6, S, 6);
  }), true);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function cardBack() {
  const W = 408, H = 570;
  return texture(canvas(W, H, (g) => {
    g.fillStyle = '#fbf8f0'; g.fillRect(0, 0, W, H);
    g.beginPath(); g.roundRect(22, 22, W - 44, H - 44, 18); g.fillStyle = '#7d1220'; g.fill();
    g.save(); g.clip(); g.lineWidth = 3;
    for (let i = -H; i < W + H; i += 26) {
      g.strokeStyle = 'rgba(244,220,170,.42)';
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); g.beginPath(); g.moveTo(i, 0); g.lineTo(i - H, H); g.stroke();
    }
    g.restore();
    g.strokeStyle = '#e9cd94'; g.lineWidth = 5; g.beginPath(); g.roundRect(36, 36, W - 72, H - 72, 12); g.stroke();
    g.fillStyle = '#7d1220'; g.beginPath(); g.ellipse(W / 2, H / 2, 86, 112, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#e9cd94'; suitPath(g, W / 2, H / 2, 110, 's');
  }), true);
}

export function disc(label: string, bg: string, fg: string) {
  return texture(canvas(256, 256, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = fg; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 ${label.length > 1 ? 100 : 150}px "Figtree Variable", sans-serif`; g.fillText(label, 128, 138);
  }), true);
}

export const softGlow = () => texture(canvas(256, 256, (g) => {
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
}), true);
