import * as THREE from 'three';
import { CARD_H, CARD_W, type Layout } from './layout';
import { CHIP_H, CHIP_R } from './chipField';

/** Stadium outline at distance `r` from the centre segment: position, outward normal, length so far. */
function outline(l: Layout, r: number, arc = 48) {
  const pts: { x: number; z: number; nx: number; nz: number; u: number }[] = [];
  const add = (cx: number, a: number) => {
    const nx = Math.cos(a), nz = Math.sin(a);
    const p = { x: cx + nx * r, z: nz * r, nx, nz, u: 0 };
    const q = pts.at(-1);
    if (q) p.u = q.u + Math.hypot(p.x - q.x, p.z - q.z);
    pts.push(p);
  };
  for (let i = 0; i <= arc; i++) add(l.straight, -Math.PI / 2 + (i / arc) * Math.PI);
  for (let i = 0; i <= arc; i++) add(-l.straight, Math.PI / 2 + (i / arc) * Math.PI);
  add(l.straight, -Math.PI / 2 + Math.PI * 2);
  if (l.portrait) for (const p of pts) { [p.x, p.z] = [-p.z, p.x]; [p.nx, p.nz] = [-p.nz, p.nx]; }
  return pts;
}

/** Sweeps a cross-section (distance out, height) around the table. */
export function sweep(l: Layout, profile: [d: number, y: number][], uvScale: number) {
  const path = outline(l, l.radius);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let v = 0;
  profile.forEach(([d, y], j) => {
    if (j) v += Math.hypot(d - profile[j - 1]![0], y - profile[j - 1]![1]);
    for (const p of path) { pos.push(p.x + p.nx * d, y, p.z + p.nz * d); uv.push(p.u * uvScale, v * uvScale); }
  });
  const n = path.length;
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Hide the seam where the loop closes.
  const nn = g.getAttribute('normal');
  for (let j = 0; j < profile.length; j++) nn.setXYZ(j * n + n - 1, nn.getX(j * n), nn.getY(j * n), nn.getZ(j * n));
  return g;
}

/** Flat stadium with planar UVs over its bounding box. */
export function stadium(l: Layout, grow = 0) {
  const pts = outline(l, l.radius + grow).slice(0, -1);
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
  const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const w = (l.portrait ? l.radius : l.straight + l.radius) * 2, h = (l.portrait ? l.straight + l.radius : l.radius) * 2;
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, 0.5 - p.getZ(i) / h);
  return g;
}

/** Chip with rounded edges. UVs match `chipTexture`: top square above, edge strip below. */
export function chipGeometry() {
  const seg = 40, b = 0.007, R = CHIP_R, H = CHIP_H, strip = 96 / 608;
  const ring: [r: number, y: number][] = [[0, H], [R * 0.6, H], [R * 0.615, H - 0.002], [R * 0.72, H - 0.002], [R * 0.735, H], [R - b, H], [R - b * 0.3, H - b * 0.3], [R, H - b], [R, b], [R - b, 0]];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  ring.forEach(([r, y], j) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(c * r, y, s * r);
      if (j < 7) uv.push(0.5 + (c * r) / R / 2, strip + (1 - strip) * (0.5 - (s * r) / R / 2));
      else uv.push(i / seg, ((y / H) * 0.9 + 0.05) * strip);
    }
  });
  const n = seg + 1;
  for (let j = 0; j < ring.length - 1; j++) {
    if (j === 6) continue; // texture jumps from face to edge; gap is closed below
    for (let i = 0; i < seg; i++) { const a = j * n + i; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  }
  // Small bevel strip that uses edge colours.
  const base = pos.length / 3;
  for (const j of [6, 7]) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3; pos.push(pos[k]!, pos[k + 1]!, pos[k + 2]!); uv.push(i / seg, 0.9 * strip); }
  for (let i = 0; i < seg; i++) { const a = base + i; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const T = 0.012;
const rounded = (w: number, h: number, r: number) => {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    .lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
};
/** Card lying in the xz plane, face up, top edge towards -z. */
export function cardGeometries() {
  const shape = rounded(CARD_W, CARD_H, 0.045);
  const unit = (g: THREE.BufferGeometry, flip: boolean) => {
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setXY(i, (flip ? -1 : 1) * (p.getX(i) / CARD_W) + 0.5, p.getY(i) / CARD_H + 0.5);
    return g;
  };
  const face = unit(new THREE.ShapeGeometry(shape, 6), false).rotateX(-Math.PI / 2).translate(0, T, 0);
  const back = unit(new THREE.ShapeGeometry(shape, 6), true).rotateY(Math.PI).rotateX(-Math.PI / 2);
  const edge = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
  const sides = edge.groups[1]!; // the caps would fight with the printed faces
  edge.clearGroups(); edge.setDrawRange(sides.start, sides.count);
  const halo = new THREE.ShapeGeometry(rounded(CARD_W + 0.07, CARD_H + 0.07, 0.075), 6).rotateX(-Math.PI / 2);
  return { face, back, edge, halo };
}

const ATLAS_COLS = 10, ATLAS_ROWS = 6;
/** Points a clone of the face geometry at one card of the atlas. */
export function aimAtCard(face: THREE.BufferGeometry, base: THREE.BufferGeometry, card: string) {
  const i = 'cdhs'.indexOf(card[1]!) * 13 + '23456789TJQKA'.indexOf(card[0]!);
  const col = i % ATLAS_COLS, row = Math.floor(i / ATLAS_COLS);
  const from = base.getAttribute('uv'), to = face.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < from.count; k++) to.setXY(k, (col + from.getX(k)) / ATLAS_COLS, 1 - (row + 1 - from.getY(k)) / ATLAS_ROWS);
  to.needsUpdate = true;
}
