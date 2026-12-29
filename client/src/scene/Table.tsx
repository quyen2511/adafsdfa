import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { RAIL, type Layout } from './layout';
import { stadium, sweep } from './geometry';
import * as tex from './textures';

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 14) =>
  Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = from + ((to - from) * i) / n; return [cx - Math.cos(a) * rx, cy + Math.sin(a) * ry]; });

export const Table = memo(function Table({ layout }: { layout: Layout }) {
  const shared = useMemo(() => ({ wood: tex.wood(), leather: tex.leatherNormal(), felt: tex.feltNormal(), carpet: tex.carpet() }), []);
  const parts = useMemo(() => {
    const feltNormal = shared.felt.clone();
    feltNormal.repeat.set(layout.portrait ? 6 : 11, layout.portrait ? 11 : 6);
    return {
      felt: stadium(layout, 0.05), print: tex.feltPrint(layout), feltNormal,
      brass: sweep(layout, arc(0.04, 0.015, 0.05, 0.05, 0, Math.PI, 8), 1),
      rail: sweep(layout, arc(RAIL / 2 + 0.07, 0, RAIL / 2 - 0.02, 0.27, -0.25, Math.PI + 0.25, 22), 0.9),
      stitch: [0.2, RAIL - 0.07].map((d) => sweep(layout, arc(d, 0.2 + (d > 0.4 ? -0.005 : 0.005), 0.014, 0.012, 0, Math.PI, 4), 1)),
      wood: sweep(layout, [...arc(RAIL + 0.24, -0.05, 0.2, 0.13, 0, Math.PI, 10), [RAIL + 0.42, -0.3], [RAIL + 0.2, -0.62], [0, -0.7]], 0.35),
      cups: layout.portrait ? [] : [[-3.1, 3.55], [3.1, 3.55], [-3.1, -3.55], [3.1, -3.55]] as [number, number][],
    };
  }, [layout, shared]);
  const cup = useMemo(() => new THREE.LatheGeometry([[0, 0.05], [0.16, 0.05], [0.185, 0.08], [0.19, 0.27], [0.215, 0.285], [0.235, 0.27], [0.235, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 40), []);

  return (
    <group>
      <mesh geometry={parts.felt} receiveShadow>
        <meshPhysicalMaterial map={parts.print} normalMap={parts.feltNormal} normalScale={[0.55, 0.55]} roughness={0.96} sheen={0.55} sheenRoughness={0.6} sheenColor="#4fae84" envMapIntensity={0.35} />
      </mesh>
      <mesh geometry={parts.brass} castShadow receiveShadow><meshStandardMaterial color="#d6a653" metalness={1} roughness={0.24} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={parts.rail} castShadow receiveShadow>
        <meshPhysicalMaterial color="#1c1210" normalMap={shared.leather} normalScale={[0.55, 0.55]} roughness={0.46} clearcoat={0.25} clearcoatRoughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      {parts.stitch.map((g, i) => <mesh key={i} geometry={g}><meshStandardMaterial color="#8c6a3c" roughness={0.7} side={THREE.DoubleSide} /></mesh>)}
      <mesh geometry={parts.wood} castShadow receiveShadow>
        <meshPhysicalMaterial map={shared.wood.map} normalMap={shared.wood.normalMap} normalScale={[0.2, 0.2]} roughness={0.36} clearcoat={0.85} clearcoatRoughness={0.14} side={THREE.DoubleSide} />
      </mesh>
      {parts.cups.map(([x, z]) => (
        <mesh key={`${x},${z}`} geometry={cup} position={[x, 0.01, z]} castShadow receiveShadow><meshStandardMaterial color="#b98d4a" metalness={1} roughness={0.28} side={THREE.DoubleSide} /></mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position-y={-2.4} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial map={shared.carpet} roughness={1} envMapIntensity={0.25} />
      </mesh>
    </group>
  );
});
