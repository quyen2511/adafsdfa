import { useEffect, useMemo, useState } from 'react';
import { type ActionType, type RoomView, evaluate } from '@poker/shared';
import { request } from '../state/net';
import { useGame, wonAmount } from '../state/store';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function ActionBar({ view }: { view: RoomView }) {
  const me = view.seats[view.mySeat]!;
  const turn = view.turn?.seat === view.mySeat ? view.turn : null, legal = turn?.legal ?? null;
  const [amount, setAmount] = useState(0);
  const [sent, setSent] = useState(-1);
  const pending = useGame((s) => s.resultShown) ? 0 : wonAmount(view, view.mySeat);
  const online = useGame((s) => s.link === 'online');
  const locked = !legal || sent === turn?.turnId || !online;
  const min = legal?.minRaiseTo ?? 0, max = legal?.maxRaiseTo ?? 0, canRaise = !!legal && legal.minRaiseTo !== null;
  useEffect(() => { if (min) setAmount(min); }, [turn?.turnId, min]);

  const act = async (type: ActionType, to?: number) => {
    if (!turn || locked) return;
    setSent(turn.turnId); // one click per turn; the server enforces it as well
    const r = await request('game:action', { turnId: turn.turnId, type, amount: to });
    if (!r.ok) setSent(-1);
  };
  const highest = Math.max(...view.seats.map((s) => s?.bet ?? 0));
  const potBet = (f: number) => clamp(Math.round(highest + (view.potTotal + (legal?.callAmount ?? 0)) * f), min, max);
  const value = clamp(amount || min, min, max), pct = max > min ? ((value - min) / (max - min)) * 100 : 100;
  const strength = useMemo(() => (me.cards && me.inHand ? evaluate([...me.cards, ...view.board]).description : null), [me.cards, me.inHand, view.board]);
  const verb = highest > 0 ? 'Raise to' : 'Bet';
  const big = 'btn h-12 min-w-0 grow basis-0 flex-col gap-0 px-1 text-[15px] leading-tight max-sm:text-sm';

  return (
    <section aria-label="Your actions" className="pointer-events-auto mx-auto w-full max-w-3xl rounded-t-2xl border border-b-0 border-line bg-panel/95 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 sm:px-4">
      <div className="mb-1.5 flex h-9 items-center gap-3 max-sm:h-auto max-sm:flex-wrap max-sm:gap-y-1">
        <dl className="flex shrink-0 gap-4 text-sm">
          <div className="flex gap-1.5"><dt className="text-muted">Stack</dt><dd className="font-bold tabular-nums">{(me.chips - pending).toLocaleString()}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Your bet</dt><dd className="font-bold tabular-nums">{me.bet.toLocaleString()}</dd></div>
          {!canRaise && strength && <div className="flex gap-1.5"><dt className="text-muted">Hand</dt><dd className="font-semibold">{strength}</dd></div>}
        </dl>
        {canRaise && (
          <div className="flex min-w-0 grow items-center gap-2 max-sm:basis-full">
            {([['½ Pot', 0.5], ['¾ Pot', 0.75], ['Pot', 1]] as const).map(([label, f]) => (
              <button key={label} disabled={locked} onClick={() => setAmount(potBet(f))} className="h-8 shrink-0 rounded-lg bg-raised px-2.5 text-xs font-semibold hover:bg-[#25342e] disabled:opacity-35">{label}</button>
            ))}
            <input type="range" aria-label="Bet size" min={min} max={max} step={1} value={value} disabled={locked} onChange={(e) => setAmount(Number(e.target.value))} style={{ '--fill': `${pct}%` } as React.CSSProperties} />
            <input type="number" aria-label="Bet amount" min={min} max={max} value={amount || ''} disabled={locked} onChange={(e) => setAmount(Math.floor(Number(e.target.value)))} onBlur={() => setAmount(value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void act('raise', value); }}
              className="h-8 w-[68px] shrink-0 rounded-lg border border-line bg-ink text-center text-sm font-bold tabular-nums outline-none focus:border-brass" />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button className={`${big} bg-[#4a1c20] text-[#ffd5d2] hover:bg-[#5e2428]`} disabled={locked} onClick={() => void act('fold')}>Fold</button>
        <button className={`${big} btn-quiet`} disabled={locked || !legal.canCheck} onClick={() => void act('check')}>Check</button>
        <button className={`${big} bg-felt hover:bg-[#178a62]`} disabled={locked || legal.canCheck} onClick={() => void act('call')}>
          <span>Call</span>{legal && !legal.canCheck && <span className="text-xs font-bold tabular-nums opacity-90">{legal.callAmount.toLocaleString()}</span>}
        </button>
        <button className={`${big} btn-brass`} disabled={locked || !canRaise} onClick={() => void act('raise', value)}>
          <span>{canRaise ? verb : 'Raise'}</span>{canRaise && <span className="text-xs font-bold tabular-nums">{value.toLocaleString()}</span>}
        </button>
        <button className={`${big} bg-ruby text-white hover:bg-[#e2434d]`} disabled={locked || !legal.canAllIn} onClick={() => void act('allin')}>
          <span>All-in</span>{legal?.canAllIn && <span className="text-xs font-bold tabular-nums opacity-90">{(me.bet + me.chips).toLocaleString()}</span>}
        </button>
      </div>
    </section>
  );
}
