import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect, useState } from 'react';
import { useGame } from '../state/store';
import { CameraRig } from './CameraRig';
import { Cards } from './Cards';
import { Buttons, Chips } from './Chips';
import { AllInEffect, Lights, TurnGlow, WinEffect } from './Effects';
import { current, layoutFor } from './layout';
import { Table } from './Table';

function World() {
  const size = useThree((s) => s.size);
  const quality = useGame((s) => s.settings.quality);
  const layout = layoutFor(size.width, size.height);
  current.layout = layout;
  return (
    <>
      <color attach="background" args={['#0a0807']} />
      <CameraRig layout={layout} />
      <Lights key={quality} shadows={{ low: 0, medium: 1024, high: 2048 }[quality]} />
      <Environment resolution={quality === 'high' ? 256 : 128} frames={1}>
        <color attach="background" args={['#0b0a0a']} />
        <Lightformer form="rect" intensity={5} color="#ffe2b8" position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={[7, 2.2, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#9fc0ff" position={[9, 4, 3]} rotation-y={-Math.PI / 2} scale={[8, 2, 1]} />
        <Lightformer form="rect" intensity={2.6} color="#ffb066" position={[-3, 3, -9]} scale={[12, 1.4, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffd9a8" position={[-9, 3, 2]} rotation-y={Math.PI / 2} scale={[7, 1.2, 1]} />
      </Environment>
      <Table layout={layout} />
      <Chips layout={layout} />
      <Buttons layout={layout} />
      <TurnGlow layout={layout} />
      <AllInEffect layout={layout} />
      <WinEffect layout={layout} />
      <Suspense fallback={null}><Cards layout={layout} /></Suspense>
      {quality !== 'low' && (
        <EffectComposer multisampling={0}>
          {quality === 'high' ? <N8AO aoRadius={0.45} intensity={2.4} distanceFalloff={0.6} halfRes quality="medium" /> : <></>}
          <Bloom mipmapBlur luminanceThreshold={1.5} intensity={0.6} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.28} darkness={0.62} />
          <SMAA />
        </EffectComposer>
      )}
    </>
  );
}

export default function Scene() {
  const quality = useGame((s) => s.settings.quality);
  const [fonts, setFonts] = useState(false);
  const [cap, setCap] = useState(2); // sharpness drops step by step if the computer cannot keep up
  useEffect(() => { // canvas textures need the fonts loaded
    void Promise.all([document.fonts.load('20px Marcellus'), document.fonts.load('700 20px "Figtree Variable"')]).finally(() => setFonts(true));
  }, []);
  const [supported] = useState(() => { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; });
  if (!supported) throw new Error('WebGL 2 is not available');
  if (!fonts) return null;
  return (
    <Canvas key={quality === 'low' ? 'plain' : 'post'} className="!absolute inset-0" shadows="percentage" dpr={Math.min(cap, devicePixelRatio, { low: 1, medium: 1.5, high: 2 }[quality])}
      camera={{ fov: 28, near: 1, far: 90, position: [0, 20, 6] }} gl={{ antialias: quality === 'low', powerPreference: 'high-performance' }}>
      {/* Sharpness comes back when frames are fast again: a covered window is slowed by the browser, not by the computer. */}
      <PerformanceMonitor bounds={() => [30, 50]} flipflops={8}
        onDecline={() => setCap((c) => Math.max(0.75, Math.min(c, devicePixelRatio) - 0.25))}
        onIncline={() => setCap((c) => Math.min(2, c + 0.25))} />
      <World />
    </Canvas>
  );
}
