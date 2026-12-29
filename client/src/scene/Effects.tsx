import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGame } from '../state/store';
import { fx, now } from './fx';
import type { Layout } from './layout';
import { softGlow } from './textures';

const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
const rnd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Soft light on the felt in front of whoever has to act. */
export function TurnGlow({ layout }: { layout: Layout }) {
  const map = useMemo(softGlow, []);
  const ref = useRef<THREE.Mesh>(null!), mat = useRef<THREE.MeshBasicMaterial>(null!);
  useFrame(({ clock }, dt) => {
    const view = useGame.getState().view, seat = view?.turn?.seat;
    const on = seat !== undefined && !!view;
    if (on) {
      const [x, z] = layout.seats[(seat - view.mySeat + 6) % 6]!.cards;
      ref.current.position.x = THREE.MathUtils.damp(ref.current.position.x, x, 8, dt);
      ref.current.position.z = THREE.MathUtils.damp(ref.current.position.z, z, 8, dt);
    }
    mat.current.opacity = THREE.MathUtils.damp(mat.current.opacity, on ? 0.2 + Math.sin(clock.elapsedTime * 3.2) * 0.05 : 0, 7, dt);
  });
  return <mesh ref={ref} rotation-x={-Math.PI / 2} position-y={0.004}><planeGeometry args={[3.7, 2.7]} /><meshBasicMaterial ref={mat} map={map} color="#ffd98a" opacity={0} {...add} /></mesh>;
}

const EMBERS = 170, CONFETTI = 260;
export function AllInEffect({ layout }: { layout: Layout }) {
  const ring = useRef<THREE.Mesh>(null!), ringMat = useRef<THREE.MeshBasicMaterial>(null!), light = useRef<THREE.PointLight>(null!), points = useRef<THREE.Points>(null!), pMat = useRef<THREE.PointsMaterial>(null!);
  const map = useMemo(softGlow, []);
  const geo = useMemo(() => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3)), []);
  const wasOn = useRef(false);
  useFrame(() => {
    const t = now() - fx.allInAt, on = t < 2.6;
    ring.current.visible = light.current.visible = points.current.visible = on;
    if (!on) { wasOn.current = false; return; }
    const [x, z] = layout.seats[fx.allInSeat]!.bet;
    const k = Math.min(1, t / 0.95), out = 1 - (1 - k) ** 3;
    ring.current.position.set(x, 0.03, z);
    ring.current.scale.setScalar(0.2 + out * 4.4);
    ringMat.current.opacity = (1 - k) * 0.9;
    light.current.position.set(x, 1.5, z);
    light.current.intensity = Math.max(0, 1 - t / 2.4) * 70 * (0.85 + 0.15 * Math.sin(t * 40));
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < EMBERS; i++) {
      const a = rnd(i, 1) * 6.283, sp = 0.5 + rnd(i, 2) * 2.6, drag = 1 - Math.exp(-t * 1.9);
      p.setXYZ(i, x + Math.cos(a) * sp * drag, 0.08 + (1.2 + rnd(i, 3) * 3) * drag - 0.35 * t * t * (0.6 + rnd(i, 4)), z + Math.sin(a) * sp * drag);
    }
    p.needsUpdate = true;
    pMat.current.opacity = Math.max(0, 1 - t / 2.3);
    wasOn.current = true;
  });
  return (
    <>
      <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[0.86, 1, 96]} /><meshBasicMaterial ref={ringMat} color={[4, 1.1, 0.35]} {...add} /></mesh>
      <pointLight ref={light} color="#ff5a2a" distance={9} decay={1.8} visible={false} />
      <points ref={points} geometry={geo} frustumCulled={false} visible={false}><pointsMaterial ref={pMat} map={map} color={[4, 1.7, 0.5]} size={0.13} {...add} /></points>
    </>
  );
}

export function WinEffect({ layout }: { layout: Layout }) {
  const mesh = useRef<THREE.InstancedMesh>(null!), beams = useRef<THREE.Group>(null!);
  const beamMat = useMemo(() => new THREE.MeshBasicMaterial({ map: softGlow(), color: '#ffcf70', ...add }), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const colors = useMemo(() => { const c = ['#f3cf7a', '#d9a441', '#fff1cf', '#c6303a', '#1f9d6b'].map((x) => new THREE.Color(x)); return Array.from({ length: CONFETTI }, (_, i) => c[i % c.length]!); }, []);
  const colored = useRef(false);
  useFrame(() => {
    if (!colored.current && mesh.current) { colors.forEach((c, i) => mesh.current.setColorAt(i, c)); mesh.current.instanceColor!.needsUpdate = true; colored.current = true; }
    const t = now() - fx.winAt, on = t < 5 && fx.winSeats.length > 0;
    mesh.current.visible = beams.current.visible = on;
    if (!on) return;
    beamMat.opacity = 0.5 * Math.min(1, t * 2.5) * Math.max(0, 1 - Math.max(0, t - 3) / 1.6);
    beams.current.children.forEach((b, i) => {
      const seat = fx.winSeats[i];
      b.visible = seat !== undefined;
      if (seat !== undefined) { const [x, z] = layout.seats[seat]!.cards; b.position.set(x, 0.006, z); b.scale.setScalar(1 + 0.08 * Math.sin(t * 5)); }
    });
    for (let i = 0; i < CONFETTI; i++) {
      const [x, z] = layout.seats[fx.winSeats[i % fx.winSeats.length]!]!.cards;
      const a = rnd(i, 1) * 6.283, sp = 0.6 + rnd(i, 2) * 2.9, tt = Math.max(0, t - rnd(i, 7) * 0.3), drag = 1 - Math.exp(-tt * 1.5);
      const y = 0.2 + (2.2 + rnd(i, 3) * 3.4) * drag * 1.2 - tt * tt * (0.4 + rnd(i, 4) * 0.35);
      o.position.set(x + Math.cos(a) * sp * drag + Math.sin(tt * 2 + i) * 0.1, Math.max(0.05, y), z + Math.sin(a) * sp * drag);
      const spin = y > 0.05 ? tt : 0;
      o.rotation.set(spin * (3 + rnd(i, 5) * 6), i, spin * (2 + rnd(i, 6) * 5));
      o.scale.setScalar(t > 4 ? Math.max(0, 5 - t) : tt > 0 ? 1 : 0);
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, undefined, CONFETTI]} frustumCulled={false} visible={false}>
        <planeGeometry args={[0.1, 0.06]} /><meshStandardMaterial side={THREE.DoubleSide} metalness={0.55} roughness={0.3} />
      </instancedMesh>
      <group ref={beams} visible={false}>
        {Array.from({ length: 6 }, (_, i) => <mesh key={i} material={beamMat} rotation-x={-Math.PI / 2}><planeGeometry args={[4.6, 3.6]} /></mesh>)}
      </group>
    </>
  );
}

/** Three-point lighting. The key and fill dim for a moment when someone goes all-in. */
export function Lights({ shadows }: { shadows: number }) {
  const key = useRef<THREE.SpotLight>(null!), fill = useRef<THREE.DirectionalLight>(null!), rim = useRef<THREE.DirectionalLight>(null!);
  const scene = useThree((s) => s.scene);
  useFrame(() => {
    const t = now() - fx.allInAt;
    const dip = t < 2.4 ? 1 - 0.55 * Math.sin(Math.min(1, t / 0.25) * Math.PI / 2) * Math.max(0, 1 - Math.max(0, t - 1.2) / 1.2) : 1;
    key.current.intensity = 560 * dip; fill.current.intensity = 0.5 * dip; rim.current.intensity = 0.75;
    scene.environmentIntensity = 0.5 * dip;
  });
  return (
    <>
      <spotLight ref={key} position={[-3.2, 11.5, 3.6]} angle={0.72} penumbra={0.75} decay={2} color="#ffe6c2" castShadow={shadows > 0}
        shadow-mapSize={[shadows || 512, shadows || 512]} shadow-bias={-0.0002} shadow-normalBias={0.012} shadow-camera-near={5} shadow-camera-far={20} shadow-radius={5} />
      <directionalLight ref={fill} position={[8, 7, 4]} color="#a8c8ff" />
      <directionalLight ref={rim} position={[1.5, 5, -9]} color="#ffb673" />
    </>
  );
}
