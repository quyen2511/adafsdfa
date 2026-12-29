import { memo, useEffect, useMemo, useRef } from 'react';
import { type PlayerStatus, type RoomView, TURN_MS } from '@poker/shared';
import { audio } from '../audio/engine';
import { follow } from '../scene/anchors';
import { current } from '../scene/layout';
import { useGame, wonAmount } from '../state/store';
import { Avatar, emojiSrc } from './bits';

const STATUS: Record<PlayerStatus, [string, string]> = {
  waiting: ['Waiting', 'text-muted'], playing: ['Playing', 'text-[#7fd6ab]'], folded: ['Folded', 'text-muted'],
  allin: ['All-in', 'text-[#ff8d7a]'], spectating: ['Spectating', 'text-[#a9c4ff]'], disconnected: ['Disconnected', 'text-[#ffb27a]'],
};
const STICKER_TEXT: Record<string, string> = { 'nice-hand': 'Nice hand!', bluff: 'Bluff?', 'all-in': 'All in!', 'good-game': 'Good game', unlucky: 'Unlucky', thinking: 'Hmm…' };

/** Countdown ring and seconds, drawn outside React so it stays smooth. */
function TimerRing({ mine }: { mine: boolean }) {
  const ring = useRef<SVGCircleElement>(null), label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, last = 99;
    const tick = () => {
      const left = Math.max(0, useGame.getState().turnEndsAt - performance.now()), k = left / TURN_MS, sec = Math.ceil(left / 1000);
      if (ring.current) { ring.current.style.strokeDashoffset = String(1 - k); ring.current.style.stroke = k > 0.5 ? '#6fdca6' : k > 0.27 ? '#f0c565' : '#ff5f57'; }
      if (sec !== last) { if (label.current) label.current.textContent = String(sec); if (mine && sec <= 5 && sec > 0 && last !== 99) audio.tick(); last = sec; }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [mine]);
  return (
    <>
      <svg viewBox="0 0 100 100" className="absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] -rotate-90"><circle cx="50" cy="50" r="46" fill="none" stroke="#0009" strokeWidth="8" /><circle ref={ring} cx="50" cy="50" r="46" fill="none" strokeWidth="8" strokeLinecap="round" pathLength={1} strokeDasharray="1" /></svg>
      <span ref={label} aria-label="Seconds left" className="absolute -bottom-2 left-1/2 min-w-6 -translate-x-1/2 rounded-full bg-black/85 px-1 text-center text-xs font-bold tabular-nums" />
    </>
  );
}

export const SeatPlate = memo(function SeatPlate({ view, rel }: { view: RoomView; rel: number }) {
  const index = (rel + view.mySeat) % 6, seat = view.seats[index];
  const shown = useGame((s) => s.resultShown);
  const reaction = useGame((s) => s.reactions.find((r) => r.seat === index));
  const ref = useMemo(() => follow(`seat${rel}`, () => current.layout.seats[rel]!.plate, 0.35), [rel]);
  const betRef = useMemo(() => follow(`bet${rel}`, () => { const [x, z] = current.layout.seats[rel]!.bet; return [x, z + 0.42]; }), [rel]);
  const handRef = useMemo(() => follow(`hand${rel}`, () => { const { cards: [x, z] } = current.layout.seats[rel]!; return [x, z + (rel === 0 ? -0.86 : current.layout.portrait ? 0.36 : 0.62)]; }), [rel]);
  if (!seat) {
    return <div ref={ref} className="absolute left-0 top-0 rounded-full border border-dashed border-ivory/25 bg-black/35 px-4 py-2 text-sm text-ivory/60">Open seat</div>;
  }
  const turn = view.turn?.seat === index;
  const pending = !shown ? wonAmount(view, index) : 0; // do not spoil the result
  const status = !shown && seat.status === 'spectating' ? 'allin' : seat.status;
  const won = shown ? wonAmount(view, index) : 0;
  const badges = [['D', view.dealerSeat, 'bg-ivory text-ink', 'Dealer'], ['SB', view.sbSeat, 'bg-[#2d62b5]', 'Small blind'], ['BB', view.bbSeat, 'bg-brass text-ink', 'Big blind']] as const;
  const [label, tone] = STATUS[status];
  const showAction = seat.lastAction && status === 'playing';
  return (
    <>
      <div ref={ref} data-seat={rel} className={`absolute left-0 top-0 flex w-40 items-center gap-2.5 rounded-full border p-1.5 pr-3 transition-[background-color,border-color,box-shadow,opacity] max-sm:w-[118px] max-sm:gap-1.5 max-sm:pr-1.5
        ${turn ? 'border-brass bg-[#1d2a24]/95 shadow-[0_0_26px_#e2bd7466]' : won ? 'border-brass bg-[#3a2f14]/95' : 'border-white/10 bg-[#0d1412]/88'} ${status === 'folded' || status === 'disconnected' ? 'opacity-75' : ''}`}>
        <span className="relative shrink-0"><Avatar id={seat.avatar} size={44} className="max-sm:!h-9 max-sm:!w-9" />{turn && <TimerRing mine={rel === 0} />}</span>
        <span className="min-w-0 grow leading-tight">
          <span className="flex items-center gap-1 text-[13px] font-semibold"><span className="truncate">{seat.nickname}</span>{seat.isHost && <span title="Host" className="shrink-0 text-[10px] text-brass">★</span>}</span>
          <span className="block text-[15px] font-bold tabular-nums text-brass max-sm:text-[13px]">{(seat.chips - pending).toLocaleString()}</span>
          <span className={`block truncate text-[11px] font-medium ${showAction ? 'text-ivory' : tone}`}>{won ? `+${won.toLocaleString()}` : showAction ? seat.lastAction : label}</span>
        </span>
        <span className="absolute -top-2 right-3 flex gap-1">
          {badges.map(([b, at, cls, title]) => at === index && <span key={b} title={title} className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-extrabold shadow ${cls}`}>{b}</span>)}
        </span>
        {reaction && (
          <span key={reaction.key} className="pointer-events-none absolute bottom-full left-1/2 z-20 -translate-x-1/2 max-sm:bottom-[70%]">
            {reaction.kind === 'emoji'
              ? <img src={emojiSrc(reaction.id)} alt={reaction.id} className="block size-14 max-w-none animate-emoji" />
              : <span className="flex animate-sticker flex-col items-center"><img src={`/emoji/s-${reaction.id}.svg`} alt="" className="size-20 max-w-none drop-shadow-lg" /><b className="-mt-2 whitespace-nowrap rounded-full bg-ivory px-3 py-0.5 text-sm text-ink shadow-lg">{STICKER_TEXT[reaction.id]}</b></span>}
          </span>
        )}
      </div>
      <span ref={betRef} className={`absolute left-0 top-0 rounded-full bg-black/70 px-2.5 py-0.5 text-sm font-bold tabular-nums ${seat.bet ? '' : 'invisible'}`}>{seat.bet.toLocaleString()}</span>
      <span ref={handRef} className={`absolute left-0 top-0 max-w-44 truncate rounded-full bg-black/80 px-3 py-1 text-xs font-semibold ${shown && seat.handName && rel !== 0 ? '' : 'invisible'} ${won ? 'text-brass' : 'text-ivory/80'}`}>{seat.handName}</span>
    </>
  );
});
