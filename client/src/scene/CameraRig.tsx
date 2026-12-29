import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { anchors, insets } from './anchors';
import { fx, now } from './fx';
import type { Layout } from './layout';

/** Fits every seat into the area the HUD leaves free, adds slow moves, and drives HTML anchors. */
export function CameraRig({ layout }: { layout: Layout }) {
  const { camera, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const s = useRef({ key: '', fit: 14, ox: 0, oy: 0, vx: 0, vy: 0, dist: 0, born: now() }).current;
  const v = useMemo(() => new THREE.Vector3(), []);

  const aim = (dist: number, dx = 0, dz = 0, tilt = layout.tilt) => {
    cam.position.set(dx, Math.cos(tilt) * dist, Math.sin(tilt) * dist + dz);
    cam.up.set(0, 0, -1);
    cam.lookAt(dx * 0.4, 0, dz * 0.4);
    cam.updateMatrixWorld();
  };
  const bounds = (dist: number) => {
    aim(dist);
    const b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
    // Plates are about 160x56 px; own cards and rail need no extra room.
    const px = Math.min(80, size.width * 0.14), py = 30;
    layout.seats.forEach((seat) => {
      v.set(seat.plate[0], 0.1, seat.plate[1]).project(cam);
      const x = (v.x * 0.5 + 0.5) * size.width, y = (0.5 - v.y * 0.5) * size.height;
      b.x0 = Math.min(b.x0, x - px); b.x1 = Math.max(b.x1, x + px); b.y0 = Math.min(b.y0, y - py); b.y1 = Math.max(b.y1, y + py);
    });
    return b;
  };

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), key = `${size.width}x${size.height}:${insets.bottom}:${insets.left}:${layout.portrait}`;
    if (key !== s.key) {
      s.key = key;
      cam.clearViewOffset(); cam.fov = 28; cam.aspect = size.width / size.height; cam.updateProjectionMatrix();
      const w = size.width - insets.left - insets.right - 12, h = size.height - insets.top - insets.bottom - 8;
      let lo = 8, hi = 80;
      for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2, b = bounds(mid); if (b.x1 - b.x0 > w || b.y1 - b.y0 > h) lo = mid; else hi = mid; }
      s.fit = hi;
      const b = bounds(hi);
      s.ox = (b.x0 + b.x1) / 2 - (insets.left + (size.width - insets.left - insets.right) / 2);
      s.oy = (b.y0 + b.y1) / 2 - (insets.top + (size.height - insets.top - insets.bottom) / 2);
      if (!s.dist) { s.dist = hi * 1.45; s.vx = s.ox; s.vy = s.oy; }
      cam.near = hi * 0.5; cam.far = hi * 3; // tight range: the post-processing depth buffer is coarse
    }
    s.vx = THREE.MathUtils.damp(s.vx, s.ox, 6, dt); s.vy = THREE.MathUtils.damp(s.vy, s.oy, 6, dt);
    cam.setViewOffset(size.width, size.height, s.vx, s.vy, size.width, size.height);
    const t = now(), all = t - fx.allInAt, win = t - fx.winAt;
    const push = all < 2.4 ? 0.05 * Math.sin(Math.min(1, all / 2.4) * Math.PI) : win < 4 ? 0.03 * Math.sin((win / 4) * Math.PI) : 0;
    const shake = all < 0.5 ? (0.5 - all) * 0.09 : 0;
    s.dist = THREE.MathUtils.damp(s.dist, s.fit * (1 - push), 2.6, dt);
    const intro = Math.max(0, 1 - (t - s.born) / 1.8) ** 3;
    aim(s.dist, Math.sin(t * 0.22) * 0.05 + Math.sin(t * 71) * shake, Math.cos(t * 0.17) * 0.04 + Math.sin(t * 83) * shake, layout.tilt + intro * 0.35);

    for (const { el, at } of anchors.values()) {
      v.set(...at()).project(cam);
      const x = (v.x * 0.5 + 0.5) * size.width, y = (0.5 - v.y * 0.5) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%)`;
    }
  });
  return null;
}
