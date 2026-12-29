import { type ReactNode, useEffect, useRef } from 'react';
import type { Avatar as AvatarId } from '@poker/shared';

const TINT: Record<AvatarId, string> = {
  fox: '#5b2f1c', wolf: '#33424f', lion: '#5c4415', tiger: '#5e3413', bear: '#452f22', panda: '#2e4a3b',
  owl: '#473322', eagle: '#2b3d5a', shark: '#1e4a5c', octopus: '#5a2340', dragon: '#1d4d2e', unicorn: '#4c3066',
};
export function Avatar({ id, size, className = '' }: { id: AvatarId; size: number; className?: string }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full ${className}`} style={{ width: size, height: size, background: `radial-gradient(circle at 50% 30%, ${TINT[id]}, #0c1210 130%)` }}>
      <img src={`/emoji/${id}.svg`} alt="" width={size * 0.7} height={size * 0.7} draggable={false} />
    </span>
  );
}
export const emojiSrc = (e: string) => `/emoji/e-${e.codePointAt(0)!.toString(16)}.svg`;

/** A card face cut from the same atlas the 3D table uses. */
export function CardFace({ card, width }: { card: string; width: number }) {
  const i = 'cdhs'.indexOf(card[1]!) * 13 + '23456789TJQKA'.indexOf(card[0]!);
  const h = (width * 570) / 408;
  return (
    <span role="img" aria-label={`${card[0] === 'T' ? '10' : card[0]} of ${{ c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' }[card[1]!]}`} className="inline-block shrink-0 bg-[#fbf8f0] shadow-md shadow-black/40"
      style={{ width, height: h, borderRadius: width * 0.08, backgroundImage: 'url(/textures/cards.webp)', backgroundSize: `${width * 10}px ${h * 6}px`, backgroundPosition: `${-(i % 10) * width}px ${-Math.floor(i / 10) * h}px` }} />
  );
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className={`m-auto max-h-[88dvh] w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-line bg-panel p-0 text-ivory backdrop:bg-black/70 ${wide ? 'max-w-3xl' : 'max-w-md'}`}>
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-display text-xl">{title}</h2>
          <button className="btn btn-quiet h-9 px-3 text-sm" onClick={() => ref.current?.close()}>Close</button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}
export const icon = (d: string) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
export const ICONS = {
  chat: icon('M4 5h16v11H9l-5 4z'), gear: icon('M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5'), rules: icon('M5 4h11l3 3v13H5zM8.5 10h7M8.5 14h7'),
  exit: icon('M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9'), smile: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5c2 2 5 2 7 0M9 9.5v.01M15 9.5v.01'),
};
