import { useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { RoomView } from '@poker/shared';
import { REVEAL_STEP } from '../state/director';
import { useGame } from '../state/store';
import { aimAtCard, cardGeometries } from './geometry';
import { now } from './fx';
import { CARD_W, type Layout } from './layout';
import { cardBack } from './textures';

interface Target { x: number; z: number; y: number; scale: number; spin: number; lean: number; faceUp: boolean; card: string | null; dim: boolean; glow: boolean; delay: number; flipDelay: number }
type Slot = { kind: 'hole'; rel: number; i: number } | { kind: 'board'; i: number };
const SLOTS: Slot[] = [
  ...Array.from({ length: 12 }, (_, n): Slot => ({ kind: 'hole', rel: n >> 1, i: n & 1 })),
  ...Array.from({ length: 5 }, (_, i): Slot => ({ kind: 'board', i })),
];

/** Where a card should be for this view, or null when it is not on the table. */
function target(slot: Slot, view: RoomView, l: Layout, resultShown: boolean): Target | null {
  const winning = resultShown ? new Set(view.winners?.flatMap((w) => w.cards)) : null;
  const showing = !!winning?.size;
  const base = { spin: 0, lean: 0, dim: false, glow: false, delay: 0, flipDelay: 0 };
  if (slot.kind === 'board') {
    const card = view.board[slot.i];
    if (!card) return null;
    const step = CARD_W * l.boardScale + l.boardGap, order = slot.i < 3 ? slot.i : 0;
    const glow = showing && winning!.has(card);
    return { ...base, x: l.board[0] + (slot.i - 2) * step, z: l.board[1], y: glow ? 0.09 : 0.004, scale: l.boardScale, faceUp: true, card, glow, dim: showing && !glow, delay: 0.1 + order * 0.22, flipDelay: 0.42 + order * 0.22 };
  }
  const seat = view.seats[(slot.rel + view.mySeat) % 6];
  if (!seat?.dealt) return null;
  const mine = slot.rel === 0;
  if (!seat.inHand && !mine) return null; // folded hands go to the muck
  const [x, z] = l.seats[slot.rel]!.cards;
  const card = seat.cards?.[slot.i] ?? null;
  const dealt = view.seats.filter((s) => s?.dealt).map((s) => s!.seat);
  const first = dealt.filter((s) => s > view.dealerSeat!).length; // seats after the dealer are dealt first
  const place = (seat.seat > view.dealerSeat! ? dealt.filter((s) => s > view.dealerSeat! && s < seat.seat).length : first + dealt.filter((s) => s < seat.seat).length);
  const open = !!card && !mine;
  const scale = mine ? l.myScale : open ? l.cardScale * 1.12 : l.cardScale;
  const gap = CARD_W * scale * (mine ? 1.06 : open ? 0.92 : 0.6);
  const glow = !!card && showing && winning!.has(card);
  const live = view.seats.filter((s) => s?.inHand).map((s) => s!.seat);
  return {
    ...base, x: x + (slot.i - 0.5) * gap, z: z + (mine || open ? 0 : slot.i * 0.02), y: (glow ? 0.09 : 0.004) + slot.i * 0.022 + (mine ? 0.05 : 0),
    scale, spin: mine || open ? 0 : (slot.i - 0.5) * -0.16, lean: mine ? 0.1 : 0,
    faceUp: !!card, card, glow, dim: mine && !seat.inHand ? true : showing && !glow,
    delay: 0.3 + (place + slot.i * dealt.length) * 0.13,
    flipDelay: view.phase === 'showdown' ? 0.35 + live.indexOf(seat.seat) * REVEAL_STEP : 0.45,
  };
}

const damp = THREE.MathUtils.damp;
function CardSlot({ slot, layout, shared }: { slot: Slot; layout: Layout; shared: ReturnType<typeof useShared> }) {
  const root = useRef<THREE.Group>(null!), body = useRef<THREE.Group>(null!);
  const face = useMemo(() => shared.geo.face.clone(), [shared]);
  const mats = useMemo(() => {
    const paper = { roughness: 0.78, specularIntensity: 0.45, envMapIntensity: 0.4 };
    return {
      face: new THREE.MeshPhysicalMaterial({ map: shared.atlas, ...paper }),
      back: new THREE.MeshPhysicalMaterial({ map: shared.back, ...paper }),
      edge: new THREE.MeshStandardMaterial({ color: '#e8e2d2', roughness: 0.8 }),
      halo: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.75, 0.55), transparent: true, opacity: 0, depthWrite: false }),
    };
  }, [shared]);
  const s = useRef({ hand: -1, on: false, startAt: 0, flipAt: 0, wantUp: false, flip: 0, card: '', shade: 0.74, seenHand: -1 }).current;

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), t = now();
    const { view, resultShown } = useGame.getState();
    const g = root.current;
    const goal = view && target(slot, view, layout, resultShown);
    if (!goal || !view) {
      s.hand = view?.handNo ?? -1; s.seenHand = s.hand;
      if (!g.visible) { s.on = false; return; }
      // Slide face down to the muck, then disappear.
      s.on = false; s.wantUp = false; s.card = '';
      s.flip = damp(s.flip, 0, 14, dt);
      const [mx, mz] = layout.deck;
      g.position.set(damp(g.position.x, mx, 7, dt), damp(g.position.y, 0.05, 7, dt), damp(g.position.z, mz, 7, dt));
      body.current.rotation.z = Math.PI * (1 - s.flip);
      mats.halo.opacity = 0;
      if (Math.hypot(g.position.x - mx, g.position.z - mz) < 0.12) g.visible = false;
      return;
    }
    if (!s.on || s.hand !== view.handNo) {
      // Animate only if we watched this card being dealt; otherwise it is simply there.
      const watched = s.seenHand !== -1 && (slot.kind === 'board' || s.hand !== view.handNo || s.on);
      s.on = true; s.hand = view.handNo; s.seenHand = view.handNo;
      s.startAt = t + (watched ? goal.delay : 0);
      s.flipAt = t + (watched ? goal.delay + goal.flipDelay : 0);
      s.wantUp = goal.faceUp;
      s.flip = watched ? 0 : goal.faceUp ? 1 : 0;
      if (watched) { g.position.set(layout.deck[0], 0.12, layout.deck[1]); g.scale.setScalar(layout.cardScale); g.rotation.set(0, 0.6, 0); }
      else { g.position.set(goal.x, goal.y, goal.z); g.scale.setScalar(goal.scale); g.rotation.set(goal.lean, goal.spin, 0); }
      g.visible = true;
    }
    if (goal.faceUp && !s.wantUp) { s.wantUp = true; s.flipAt = t + goal.flipDelay; }
    if (goal.card && goal.card !== s.card) { aimAtCard(face, shared.geo.face, goal.card); s.card = goal.card; }

    if (t >= s.startAt) {
      const k = 9.5;
      g.position.x = damp(g.position.x, goal.x, k, dt);
      g.position.z = damp(g.position.z, goal.z, k, dt);
      g.scale.setScalar(damp(g.scale.x, goal.scale, k, dt));
      g.rotation.y = damp(g.rotation.y, goal.spin, k, dt);
      g.rotation.x = damp(g.rotation.x, goal.lean, k, dt);
    }
    if (s.wantUp && t >= s.flipAt) s.flip = Math.min(1, s.flip + dt / 0.42);
    const e = s.flip < 0.5 ? 2 * s.flip * s.flip : 1 - (-2 * s.flip + 2) ** 2 / 2;
    const flat = Math.hypot(g.position.x - goal.x, g.position.z - goal.z);
    const lift = Math.sin(Math.PI * e) * CARD_W * goal.scale * 0.62 + Math.min(0.35, flat * 0.12);
    g.position.y = damp(g.position.y, goal.y + lift, 22, dt);
    body.current.rotation.z = Math.PI * (1 - e);
    s.shade = damp(s.shade, goal.dim ? 0.26 : 0.74, 6, dt);
    mats.face.color.setScalar(s.shade); mats.back.color.setScalar(s.shade);
    mats.halo.opacity = damp(mats.halo.opacity, goal.glow ? 0.95 : 0, 6, dt);
  });

  return (
    <group ref={root} visible={false}>
      <mesh geometry={shared.geo.halo} material={mats.halo} position-y={-0.003} />
      <group ref={body}>
        <mesh geometry={face} material={mats.face} castShadow receiveShadow />
        <mesh geometry={shared.geo.back} material={mats.back} castShadow receiveShadow />
        <mesh geometry={shared.geo.edge} material={mats.edge} />
      </group>
    </group>
  );
}

function useShared() {
  const atlas = useTexture('/textures/cards.webp');
  return useMemo(() => {
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.needsUpdate = true;
    return { atlas, back: cardBack(), geo: cardGeometries() };
  }, [atlas]);
}
export function Cards({ layout }: { layout: Layout }) {
  const shared = useShared();
  return <>{SLOTS.map((slot, i) => <CardSlot key={i} slot={slot} layout={layout} shared={shared} />)}</>;
}
