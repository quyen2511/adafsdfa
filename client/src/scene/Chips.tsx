import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGame } from '../state/store';
import { DENOMS, chips } from './chipField';
import { chipGeometry } from './geometry';
import type { Layout } from './layout';
import { chipTexture, disc } from './textures';

const MAX = 420;
export function Chips({ layout }: { layout: Layout }) {
  const geometry = useMemo(chipGeometry, []);
  const materials = useMemo(() => DENOMS.map((d) => new THREE.MeshPhysicalMaterial({ map: chipTexture(d), roughness: 0.62, specularIntensity: 0.6, envMapIntensity: 0.6 })), []);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const m = useMemo(() => ({ mat: new THREE.Matrix4(), q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), p: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1) }), []);
  useEffect(() => { chips.dirty = true; }, [layout]);
  const wasMoving = useRef(true);

  useFrame(() => {
    const moving = chips.moving;
    if (!moving && !wasMoving.current && !chips.dirty) return;
    wasMoving.current = moving; // one more pass after the last flight lands
    chips.dirty = false;
    const n = DENOMS.map(() => 0);
    chips.draw((denom, x, y, z, spin) => {
      const k = DENOMS.indexOf(denom as (typeof DENOMS)[number]), mesh = refs.current[k];
      if (!mesh || n[k]! >= MAX) return;
      mesh.setMatrixAt(n[k]!++, m.mat.compose(m.p.set(x, y + 0.002, z), m.q.setFromAxisAngle(m.up, spin), m.one));
    });
    refs.current.forEach((mesh, k) => { if (mesh) { mesh.count = n[k]!; mesh.instanceMatrix.needsUpdate = true; } });
  });
  return (
    <>
      {DENOMS.map((d, k) => (
        <instancedMesh key={d} ref={(r) => { refs.current[k] = r; }} args={[geometry, materials[k], MAX]} count={0} castShadow receiveShadow frustumCulled={false} />
      ))}
    </>
  );
}

/** Dealer and blind buttons glide to their seats. */
export function Buttons({ layout }: { layout: Layout }) {
  const looks = useMemo(() => ([['dealerSeat', 'D', '#f6f1e4', '#1c1c1f', 0.21], ['sbSeat', 'SB', '#2d62b5', '#ffffff', 0.15], ['bbSeat', 'BB', '#e0a526', '#2a1a05', 0.15]] as const)
    .map(([key, label, bg, fg, r]) => ({ key, r, map: disc(label, bg, fg), bg })), []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    const view = useGame.getState().view;
    looks.forEach(({ key }, i) => {
      const g = refs.current[i], seat = view?.[key];
      if (!g) return;
      if (!view || seat == null) { g.visible = false; return; }
      const rel = (seat - view.mySeat + 6) % 6, [bx, bz] = layout.seats[rel]!.button;
      // Heads-up the dealer is also the small blind: sit side by side.
      const both = i === 1 && view.dealerSeat === view.sbSeat;
      const x = bx + (both ? 0.4 * (bx > 0 ? -1 : 1) * (layout.portrait || rel % 3 ? 1 : -1) : 0), z = bz;
      if (!g.visible) g.position.set(x, 0, z);
      g.visible = true;
      g.position.x = THREE.MathUtils.damp(g.position.x, x, 5, Math.min(dt, 0.05));
      g.position.z = THREE.MathUtils.damp(g.position.z, z, 5, Math.min(dt, 0.05));
    });
  });
  return (
    <>
      {looks.map(({ key, r, map, bg }, i) => (
        <group key={key} ref={(g) => { refs.current[i] = g; }} visible={false}>
          <mesh position-y={0.03} castShadow receiveShadow><cylinderGeometry args={[r, r, 0.055, 40]} /><meshPhysicalMaterial color={bg} roughness={0.3} clearcoat={0.6} /></mesh>
          <mesh position-y={0.0585} rotation-x={-Math.PI / 2} receiveShadow><circleGeometry args={[r * 0.98, 40]} /><meshPhysicalMaterial map={map} roughness={0.3} clearcoat={0.6} /></mesh>
        </group>
      ))}
    </>
  );
}
