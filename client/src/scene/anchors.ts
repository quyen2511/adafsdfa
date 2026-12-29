import type { P2 } from './layout';

/** HTML elements that follow points in the 3D scene. The camera rig moves them every frame. */
export interface Anchor { el: HTMLElement; at: () => readonly [x: number, y: number, z: number] }
export const anchors = new Map<string, Anchor>();
export const follow = (key: string, at: () => P2, y = 0.1) => (el: HTMLElement | null) => {
  if (el) anchors.set(key, { el, at: () => { const [x, z] = at(); return [x, y, z]; } });
  else anchors.delete(key);
};
/** Screen area the HUD keeps for itself, in pixels. */
export const insets = { top: 56, bottom: 120, left: 0, right: 0 };
