import type { Avatar } from '@poker/shared';
import * as THREE from 'three';
import { PENALTY } from './fx';

const SHIRTS = ['#c6303a', '#2d62b5', '#1f9d6b', '#d98a1f', '#7a4bb8', '#138a96'];
/** Emoji yellow for everyone: nobody's real skin, and it stands out from the poop. */
const SKIN = new THREE.Color('#ffc23d');
const HAIRS = ['#2a1b14', '#5b3420', '#161418', '#7c4a22', '#31211c', '#8d5a2b'];
const BROWN = '#a4622f';
const SICK = new THREE.Color('#86b34a');

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ease = (t: number, from: number, to: number) => { const k = clamp((t - from) / (to - from), 0, 1); return k * k * (3 - 2 * k); };
const mat = (color: THREE.ColorRepresentation, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness });
const ball = new THREE.SphereGeometry(1, 40, 28);
const pill = new THREE.CapsuleGeometry(1, 1, 8, 20); // radius 1, straight part 1

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, at: [number, number, number], scale: number | [number, number, number] = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...at);
  if (typeof scale === 'number') m.scale.setScalar(scale); else m.scale.set(...scale);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---- the poop -----------------------------------------------------------------

const RINGS = 220, SIDES = 24, TURNS = 2.75;
const thick = (u: number) => 0.235 * (1 - 0.58 * u) * Math.sqrt(clamp((1 - u) / 0.13, 0.0004, 1));
/** Centre line of the swirl: a coil that rises, tightens and ends in a curled tip. */
function coil(u: number, out = new THREE.Vector3()) {
  const a = -Math.PI * 0.6 + u * TURNS * Math.PI * 2, r = 0.42 * (1 - u) ** 0.85;
  return out.set(Math.cos(a) * r * 1.12, 0.22 + 0.72 * u + 0.2 * Math.max(0, u - 0.8) / 0.2, Math.sin(a) * r);
}
function swirl() {
  const pos: number[] = [], idx: number[] = [];
  const c = new THREE.Vector3(), next = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS;
    coil(u, c); coil(Math.min(1, u + 0.002), next); t.copy(coil(Math.max(0, u - 0.002), n)).sub(next).negate().normalize();
    n.crossVectors(up, t).normalize(); b.crossVectors(t, n);
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2, x = Math.cos(a) * thick(u), y = Math.sin(a) * thick(u);
      pos.push(c.x + n.x * x + b.x * y, c.y + n.y * x + b.y * y, c.z + n.z * x + b.z * y);
      if (i === RINGS) continue;
      const k = i * SIDES + j, l = i * SIDES + ((j + 1) % SIDES);
      idx.push(k, l, k + SIDES, l, l + SIDES, k + SIDES);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

class Poop {
  readonly group = new THREE.Group();
  private readonly geo = swirl();
  private readonly stub: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly pupils: THREE.Mesh[] = [];

  constructor() {
    const brown = new THREE.MeshPhysicalMaterial({ color: BROWN, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
    add(this.group, this.geo, brown, [0, 0, 0]);
    this.core = add(this.group, new THREE.ConeGeometry(0.4, 0.8, 32), brown, [0, 0.42, 0]);
    add(this.group, ball, brown, [0, 0.16, 0], [0.47, 0.15, 0.42]); // closes the underside
    const start = coil(0);
    add(this.group, ball, brown, [start.x, start.y, start.z], thick(0));
    this.stub = add(this.group, ball, brown, [0, 0, 0]);
    const white = mat('#ffffff', 0.25), black = mat('#111111', 0.15), dark = mat('#3a120a', 0.7), pink = mat('#f0708a', 0.4);
    for (const x of [-0.2, 0.2]) {
      const eye = new THREE.Group();
      eye.position.set(x, 0.56, 0.42);
      this.group.add(eye);
      add(eye, ball, white, [0, 0, 0], [0.125, 0.13, 0.085]);
      this.pupils.push(add(eye, ball, black, [0, 0, 0.065], [0.062, 0.066, 0.035]));
      add(eye, ball, white, [0.022, 0.028, 0.097], 0.015);
    }
    // A wide open smile: flat on top, round below.
    const smile = new THREE.Shape();
    smile.moveTo(-0.17, 0); smile.quadraticCurveTo(0, -0.045, 0.17, 0); smile.bezierCurveTo(0.17, -0.2, -0.17, -0.2, -0.17, 0);
    add(this.group, new THREE.ExtrudeGeometry(smile, { depth: 0.12, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 20 }), dark, [0, 0.36, 0.545]);
    add(this.group, ball, pink, [0, 0.262, 0.668], [0.085, 0.038, 0.022]);
  }
  /** Keeps only the first part of the swirl, from the bottom up. */
  cut(u: number) {
    const ring = Math.round(u * RINGS), k = ring / RINGS;
    this.geo.setDrawRange(0, ring * SIDES * 6);
    coil(k, this.stub.position);
    this.stub.scale.setScalar(thick(k));
    this.core.scale.y = clamp(k * 1.05, 0.3, 1);
    this.core.position.y = 0.02 + 0.4 * this.core.scale.y;
  }
  look(x: number, y: number) { for (const p of this.pupils) { p.position.x = x; p.position.y = y; } }
}

// ---- name plate ---------------------------------------------------------------

function namePlate(name: string, avatar: Avatar) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 236;
  const g = c.getContext('2d')!, t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const draw = (img?: HTMLImageElement) => {
    g.fillStyle = '#17130a'; g.fillRect(0, 0, 1024, 236);
    g.strokeStyle = '#e2bd74'; g.lineWidth = 10; g.strokeRect(14, 14, 996, 208);
    g.fillStyle = '#ffe9b8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const icon = 150, room = 940 - icon - 24;
    let size = 132;
    do g.font = `700 ${size}px "Figtree Variable", system-ui, sans-serif`; while (g.measureText(name).width > room && (size -= 6) > 40);
    const w = Math.min(room, g.measureText(name).width), left = 512 - (w + icon + 24) / 2;
    if (img) g.drawImage(img, left, 43, icon, icon);
    g.fillText(name, left + icon + 24 + w / 2, 124, room);
    t.needsUpdate = true;
  };
  draw();
  const img = new Image();
  img.onload = () => draw(img);
  img.src = `/emoji/${avatar}.svg`;
  return t;
}

// ---- the player ---------------------------------------------------------------

const MOUTH = new THREE.Vector3(0, 1.4, 0.66);
const Y = new THREE.Vector3(0, 1, 0);

/**
 * A cartoon player who has to eat a smiling poop because they ran out of chips.
 * Everything is a function of the time since the scene started, so late frames never break it.
 */
export class Eater {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly poop = new Poop();
  private readonly skin: THREE.MeshStandardMaterial;
  private readonly eyes: { open: THREE.Group; pupil: THREE.Mesh; lid: THREE.Mesh; cross: THREE.Group; brow: THREE.Mesh }[] = [];
  private readonly cheeks: THREE.Mesh[] = [];
  private readonly mouth: THREE.Mesh;
  private readonly tongue: THREE.Mesh;
  private readonly arms: { side: number; upper: THREE.Mesh; lower: THREE.Mesh; hand: THREE.Mesh }[] = [];
  private readonly crumbs: THREE.Mesh[] = [];
  private readonly fumes: THREE.Mesh[] = [];
  private readonly sweat: THREE.Mesh[] = [];
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly e = new THREE.Vector3();

  constructor(name: string, avatar: Avatar, look: number) {
    this.skin = mat(SKIN, 0.6);
    const shirt = mat(SHIRTS[look % 6]!, 0.75), hair = mat(HAIRS[look % 6]!, 0.7), white = mat('#ffffff', 0.25), black = mat('#141210', 0.2);
    const { group, body, head } = this;

    // Table with the name on its front
    const wood = mat('#4a2a17', 0.45), felt = mat('#12704f', 0.95), brass = mat('#d6ab58', 0.3);
    add(group, new THREE.BoxGeometry(2.7, 0.74, 1.3), wood, [0, -0.43, 0.75]);
    add(group, new THREE.BoxGeometry(2.86, 0.1, 1.46), brass, [0, -0.05, 0.75]);
    add(group, new THREE.BoxGeometry(2.74, 0.04, 1.34), felt, [0, 0.005, 0.75]);
    const plate = add(group, new THREE.PlaneGeometry(2.5, 0.576), new THREE.MeshBasicMaterial({ map: namePlate(name, avatar), toneMapped: false }), [0, -0.44, 1.405]);
    plate.castShadow = plate.receiveShadow = false;

    group.add(body);
    add(body, pill, shirt, [0, 0.24, -0.1], [0.56, 0.42, 0.4]);
    add(body, pill, this.skin, [0, 0.95, -0.08], [0.17, 0.12, 0.17]);
    add(body, new THREE.TorusGeometry(0.2, 0.055, 12, 32), shirt, [0, 0.87, -0.07]).rotation.x = Math.PI / 2;

    head.position.set(0, 1.05, -0.02);
    body.add(head);
    add(head, ball, this.skin, [0, 0.72, 0], [0.7, 0.72, 0.64]);
    add(head, ball, hair, [0, 0.86, -0.1], [0.74, 0.68, 0.64]);
    for (const [x, y, r] of [[-0.34, 1.28, 0.24], [-0.05, 1.38, 0.28], [0.27, 1.32, 0.26], [0.48, 1.16, 0.2], [-0.52, 1.1, 0.19]] as const) add(head, ball, hair, [x, y, 0.2], [r, r * 0.78, r]);
    add(head, ball, this.skin, [0, 0.64, 0.66], [0.095, 0.085, 0.1]);
    for (const s of [-1, 1]) {
      add(head, ball, this.skin, [s * 0.7, 0.68, -0.02], [0.1, 0.16, 0.12]);
      this.cheeks.push(add(head, ball, this.skin, [s * 0.32, 0.46, 0.36], 0.15));
      const open = new THREE.Group(), cross = new THREE.Group();
      for (const g of [open, cross]) { g.position.set(s * 0.25, 0.82, 0.52); g.rotation.y = s * 0.2; head.add(g); }
      add(open, ball, white, [0, 0, 0], [0.17, 0.19, 0.11]);
      const pupil = add(open, ball, black, [0, 0, 0.09], [0.07, 0.078, 0.035]);
      const lid = add(open, ball, this.skin, [0, 0, 0.012], [0.18, 0.2, 0.115]);
      for (const r of [-1, 1]) add(cross, pill, black, [0, 0, 0.12], [0.026, 0.13, 0.026]).rotation.z = r * Math.PI / 4;
      const brow = add(head, pill, hair, [s * 0.26, 1.07, 0.57], [0.038, 0.1, 0.038]);
      this.eyes.push({ open, pupil, lid, cross, brow });
      this.arms.push({
        side: s, upper: add(group, pill, shirt, [0, 0, 0]), lower: add(group, pill, this.skin, [0, 0, 0]),
        hand: add(group, ball, this.skin, [0, 0, 0], [0.13, 0.15, 0.15]),
      });
    }
    this.mouth = add(head, ball, mat('#4a1210', 0.7), [0, 0.38, 0.55], [0.16, 0.05, 0.08]);
    this.tongue = add(head, ball, mat('#f0708a', 0.4), [0, 0.3, 0.62], [0.1, 0.16, 0.05]);

    group.add(this.poop.group);
    const brown = mat(BROWN, 0.5), fume = new THREE.MeshBasicMaterial({ color: '#a6d84a', transparent: true, opacity: 0.32, depthWrite: false });
    const drop = new THREE.MeshStandardMaterial({ color: '#8fd0ff', roughness: 0.1, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 24; i++) this.crumbs.push(add(group, ball, brown, [0, 0, 0]));
    for (let i = 0; i < 9; i++) { const m = add(group, ball, fume, [0, 0, 0]); m.castShadow = m.receiveShadow = false; this.fumes.push(m); }
    for (let i = 0; i < 4; i++) this.sweat.push(add(head, ball, drop, [0, 0, 0]));
  }

  private limb(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    // The capsule is 3 long before scaling; it reaches a little past both joints.
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Y, this.e.copy(b).sub(a).normalize());
    m.scale.set(r, a.distanceTo(b) / 2.7, r);
  }

  update(t: number) {
    const { bites, lift, sick, end } = PENALTY, [b1, b2, b3] = bites;
    // Pop in, and shrink away at the end.
    const inK = clamp(t / 0.55, 0, 1), pop = 1 + 1.9 * (inK - 1) ** 3 + 0.9 * (inK - 1) ** 2;
    this.group.scale.setScalar(Math.max(0.001, pop * (1 - ease(t, end - 0.35, end))));

    const near = Math.max(...bites.map((b) => 1 - Math.min(1, Math.abs(t - b) / 0.24))); // 1 at each bite
    const ill = ease(t, sick - 0.25, sick + 0.25);
    const chewing = bites.some((b) => t > b + 0.15 && t < b + 0.85) ? 1 : 0;
    const chew = chewing * Math.sin(t * 19);
    const green = 0.25 * ease(t, b1, b1 + 0.5) + 0.25 * ease(t, b2, b2 + 0.5) + 0.35 * ease(t, b3, sick);
    this.skin.color.copy(SKIN).lerp(SICK, green);

    // Body and head: refuse, lean into each bite, then sway.
    const refuse = ease(t, 0.45, 0.6) * (1 - ease(t, lift, lift + 0.3));
    this.body.rotation.z = ill * Math.sin((t - sick) * 4.2) * 0.07;
    this.body.position.y = Math.sin(t * 2.4) * 0.012;
    this.head.rotation.set(near * 0.16 - 0.1 * refuse + chew * 0.02 - ill * 0.08, refuse * Math.sin(t * 17) * 0.38, ill * Math.sin((t - sick) * 4.2 + 0.7) * 0.16);

    // Poop: on the table, then lifted with the tip towards the mouth, gone after the last bite.
    const up = ease(t, lift, lift + 0.5), away = 1 - near;
    const swallow = ease(t, b3 - 0.12, b3 + 0.1);
    const p = this.poop.group;
    const left = t < b1 ? 1 : t < b2 ? 0.74 : 0.5;
    // Each bite takes the top, so the rest is raised to keep reaching the mouth.
    const raise = 0.1 * ease(t, b1 + 0.1, b1 + 0.6) + 0.1 * ease(t, b2 + 0.1, b2 + 0.6);
    p.position.set(0, lerp(0.03, 0.56 + raise - 0.2 * away, up), lerp(0.8, 0.98 + 0.16 * away, up));
    p.position.lerp(MOUTH, swallow);
    p.rotation.x = -0.32 * up;
    p.rotation.z = (1 - up) * Math.sin(t * 5) * 0.06;
    p.scale.setScalar(Math.max(0.001, 0.98 * (1 - swallow)));
    p.visible = swallow < 1;
    this.poop.cut(left);
    this.poop.look(Math.sin(t * 2.2) * 0.02 * (1 - up), up * 0.035);

    // Arms follow the poop, then hold the belly.
    const free = ease(t, b3 + 0.05, b3 + 0.4);
    for (const { side, upper, lower, hand } of this.arms) {
      const shoulder = this.a.set(side * 0.54, 0.62, -0.05);
      const wrist = this.b.set(side * lerp(0.72, 0.6, up), lerp(0.14, 0.78 + raise - 0.2 * away, up), lerp(0.95, 1.02 + 0.16 * away, up));
      wrist.lerp(new THREE.Vector3(side * 0.4, 0.2, 0.5), free);
      hand.position.copy(wrist);
      const elbow = new THREE.Vector3(side * 0.92, 0.3, 0.42).lerp(new THREE.Vector3(side * 0.95, 0.42, 0.3), free);
      this.limb(upper, shoulder, elbow, 0.15);
      this.limb(lower, elbow, wrist, 0.1);
    }

    // Face
    const shut = Math.max(near, chewing * 0.62);
    for (const [i, { open, pupil, lid, cross, brow }] of this.eyes.entries()) {
      const s = i ? 1 : -1;
      open.visible = ill < 0.5; cross.visible = !open.visible;
      open.scale.setScalar(1 + 0.12 * (1 - shut) * ease(t, 0.3, 0.6));
      pupil.position.set(-s * 0.02, -0.07 * (1 - free), 0.09);
      lid.position.y = lerp(0.36, 0.0, shut); lid.position.z = lerp(-0.1, 0.02, shut); lid.visible = shut > 0.05;
      brow.rotation.z = Math.PI / 2 + s * -0.42;
      brow.position.y = 1.09 + 0.05 * (1 - shut);
      this.cheeks[i]!.scale.setScalar(0.15 + chewing * (0.13 + 0.03 * Math.sin(t * 19 + i * 2)) + 0.05 * (1 - ill) * free);
    }
    const gape = Math.max(near * (t < sick ? 1 : 0), ill * 0.75);
    this.mouth.scale.set(0.15 + gape * 0.07 - refuse * 0.03, 0.035 + gape * 0.15 + Math.max(0, chew) * 0.03, 0.09);
    this.mouth.position.y = 0.37 - gape * 0.03;
    this.tongue.visible = ill > 0.05;
    this.tongue.scale.set(0.1, 0.15 * ill + 0.001, 0.045);
    this.tongue.position.y = 0.33 - 0.08 * ill;

    // Crumbs fly from every bite.
    this.crumbs.forEach((m, i) => {
      const k = t - bites[i % 3]!, r = (n: number) => { const v = Math.sin(i * 12.99 + n * 78.23) * 43758.55; return v - Math.floor(v); };
      m.visible = k > 0 && k < 0.8;
      if (!m.visible) return;
      m.position.set((r(1) - 0.5) * 2.6 * k, MOUTH.y - 0.15 + (1 + r(2) * 1.4) * k - 4.2 * k * k, MOUTH.z + 0.2 + r(3) * 1.1 * k);
      m.scale.setScalar(0.02 + r(4) * 0.035);
    });
    // Sweat while waiting for it, green fumes afterwards.
    this.sweat.forEach((m, i) => {
      const k = (t * 1.3 + i * 0.25) % 1, side = i % 2 ? 1 : -1;
      m.visible = t > 0.6 && t < b3 && k < 0.8;
      m.position.set(side * (0.56 + 0.3 * k), 1.05 + 0.35 * k - 0.7 * k * k, 0.42);
      m.scale.set(0.035, 0.05, 0.035);
    });
    this.fumes.forEach((m, i) => {
      const k = (t - sick - i * 0.13) / 1.3;
      m.visible = k > 0 && k < 1;
      if (!m.visible) return;
      m.position.set(Math.sin(k * 7 + i) * 0.16 + (i % 3 - 1) * 0.3 * k, MOUTH.y - 0.05 + k * 1.25, MOUTH.z + 0.15 + 0.35 * k);
      m.scale.setScalar(0.17 * Math.sin(k * Math.PI));
    });
  }
}
