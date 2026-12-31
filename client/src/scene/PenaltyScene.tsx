import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { type Penalty, useGame } from '../state/store';
import { Eater } from './eater';
import { now } from './fx';

/** Room each player takes, in world units, with the table and the hair. */
const CELL_W = 3.15, CELL_H = 4, MID_Y = 1.0;

function Eaters({ penalty }: { penalty: Penalty }) {
  const { camera, size } = useThree();
  const eaters = useMemo(() => penalty.players.map((p) => new Eater(p.nickname, p.avatar, p.seat)), [penalty]);
  // As many columns as make everyone largest.
  const n = eaters.length, aspect = size.width / size.height;
  const fit = (cols: number) => Math.max(Math.ceil(n / cols) * CELL_H, (cols * CELL_W) / aspect);
  const cols = eaters.map((_, i) => i + 1).reduce((a, b) => (fit(b) < fit(a) ? b : a));
  const rows = Math.ceil(n / cols), cam = camera as THREE.PerspectiveCamera;
  const dist = fit(cols) / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) + 0.8;
  cam.position.set(0, dist * 0.13, dist);
  cam.lookAt(0, 0, 0);
  useFrame(() => { const t = now() - penalty.at; for (const e of eaters) e.update(t); });
  return eaters.map((e, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols);
    return (
      <group key={i} position={[((i % cols) - (inRow - 1) / 2) * CELL_W, ((rows - 1) / 2 - row) * CELL_H - MID_Y, 0]}>
        <primitive object={e.group} />
      </group>
    );
  });
}

export default function PenaltyScene({ penalty }: { penalty: Penalty }) {
  const quality = useGame((s) => s.settings.quality);
  return (
    <Canvas className="!absolute inset-0 !pointer-events-none" shadows={quality === 'low' ? false : 'percentage'} dpr={Math.min(devicePixelRatio, quality === 'low' ? 1 : 2)}
      camera={{ fov: 26, near: 1, far: 60 }} gl={{ antialias: true, alpha: true }}>
      <hemisphereLight args={['#fff4e2', '#5a4032', 1.7]} />
      <directionalLight position={[-3, 7, 8]} intensity={2.4} color="#fff0d8" castShadow={quality !== 'low'} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005} shadow-normalBias={0.03}
        shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={7} shadow-camera-bottom={-7} />
      <directionalLight position={[5, 3, -4]} intensity={2} color="#ffb673" />
      <Eaters penalty={penalty} />
    </Canvas>
  );
}
