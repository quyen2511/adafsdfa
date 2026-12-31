import { Component, type ReactNode, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomView } from '@poker/shared';
import { audio } from '../audio/engine';
import { follow, insets } from '../scene/anchors';
import { CARD_H, current } from '../scene/layout';
import { leaveRoom, request } from '../state/net';
import { useGame } from '../state/store';
import { ActionBar } from './ActionBar';
import { Avatar, ICONS } from './bits';
import { ChatPanel, Reactions } from './Chat';
import { SeatPlate } from './SeatPlate';

const Scene = lazy(() => import('../scene/Scene'));
const loadPenalty = () => import('../scene/PenaltyScene');
const PenaltyScene = lazy(loadPenalty);

/** Without WebGL there is no table to draw. Say so and keep the rest of the game usable. */
class SceneGuard extends Component<{ children: ReactNode; quiet?: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <div role="alert" className="absolute inset-0 grid place-items-center p-6 text-center">
        <div className="max-w-sm"><p className="font-display text-xl">The 3D table could not start</p><p className="mt-2 text-sm text-muted">Turn on hardware acceleration in your browser's system settings, then reload. You can still act with the buttons below.</p></div>
      </div>
    );
  }
}

function PlayerList({ view }: { view: RoomView }) {
  return (
    <ul className="space-y-1.5">
      {view.seats.map((s, i) => (
        <li key={i} className="flex h-9 items-center gap-3 text-sm">
          <span className="w-4 text-muted tabular-nums">{i + 1}</span>
          {s ? <><Avatar id={s.avatar} size={30} /><span className="truncate font-medium">{s.nickname}{i === view.mySeat && <span className="text-muted"> (you)</span>}</span>
            <span className="ml-auto shrink-0 text-xs text-muted">{!s.connected ? 'Disconnected' : s.isHost ? 'Host' : ''}</span></>
            : <span className="text-muted/70">Open seat</span>}
        </li>
      ))}
    </ul>
  );
}

function WaitingPanel({ view }: { view: RoomView }) {
  const toast = useGame((s) => s.toast);
  const count = view.seats.filter(Boolean).length;
  const me = view.seats[view.mySeat], host = view.seats.find((s) => s?.isHost);
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${what} copied`); } catch { toast(`Copy this: ${text}`); }
  };
  return (
    <div className="pointer-events-auto absolute left-1/2 top-[46%] w-[min(340px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 animate-rise rounded-2xl border border-line bg-panel/95 p-5">
      <p className="text-sm text-muted">Room code</p>
      <div className="mt-0.5 flex items-center justify-between gap-3">
        <strong className="font-display text-3xl tracking-[.14em]">{view.code}</strong>
        <button className="btn btn-quiet h-9 px-3 text-sm" onClick={() => void copy('Invite link', `${location.origin}/?room=${view.code}`)}>Copy invite</button>
      </div>
      <p className="mb-1 mt-4 text-sm text-muted">{count} of 6 seats taken</p>
      <PlayerList view={view} />
      <div className="mt-4">
        {view.started ? <p className="text-center text-sm">Waiting for another player. The game goes on by itself.</p>
          : me?.isHost ? <>
            <button className="btn btn-brass w-full" disabled={!view.canStart} onClick={() => void request('game:start', {})}>Start game</button>
            {!view.canStart && <p className="mt-2 text-center text-sm text-muted">You need at least two players.</p>}
          </> : <p className="text-center text-sm">Waiting for {host?.nickname ?? 'the host'} to start.</p>}
      </div>
    </div>
  );
}

function Pot({ view }: { view: RoomView }) {
  const ref = useMemo(() => follow('pot', () => { const { pot: [x, z], portrait } = current.layout; return portrait ? [x, z - 0.42] : [x + 0.72, z]; }), []);
  const side = view.pots.length > 1;
  return (
    <div ref={ref} className="absolute left-0 top-0">
      {/* Beside the chips on a wide table, centred above them on a tall one. */}
      <div className={`translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-3.5 py-1 text-sm [@media(max-aspect-ratio:85/100)]:translate-x-0 ${view.potTotal ? '' : 'invisible'}`}>
      <span className="text-ivory/70">Pot</span> <b className="tabular-nums text-brass">{view.potTotal.toLocaleString()}</b>
      {side && <span className="ml-2 text-xs text-ivory/75">{view.pots.map((p, i) => `${i ? `Side ${view.pots.length > 2 ? i : ''}`.trim() : 'Main'} ${p.toLocaleString()}`).join(' · ')}</span>}
      </div>
    </div>
  );
}

function BannerView({ shifted }: { shifted: boolean }) {
  const banner = useGame((s) => s.banner);
  const at = useMemo(() => follow('banner', () => { const { board, boardScale, portrait } = current.layout; return [board[0], board[1] + (CARD_H * boardScale) / 2 + (portrait ? 0.75 : 0.42)]; }), []);
  return (
    <>
      {banner?.kind === 'allin' && (
        <div key={banner.id} className={`absolute inset-x-0 top-[34%] animate-slam text-center ${shifted ? 'pl-[276px]' : ''}`} style={{ textShadow: '0 0 34px #ff5a2acc, 0 4px 14px #000' }}>
          <div className="font-display text-[clamp(56px,11vw,130px)] uppercase leading-none tracking-[.06em] text-[#ffe9cf]">{banner.title}</div>
          <div className="mt-1 text-xl font-semibold text-[#ffc79c]">{banner.subtitle}</div>
        </div>
      )}
      <div ref={at} className="absolute left-0 top-0 z-10">
        {banner?.kind === 'win' && (
          <div key={banner.id} role="status" className="animate-rise whitespace-nowrap rounded-2xl border border-brass/70 bg-[#17130a]/92 px-7 py-2.5 text-center shadow-[0_0_50px_#e2bd7455]">
            <div className="font-display text-2xl text-brass">{banner.title}</div>
            <div className="whitespace-pre-line text-sm">{banner.subtitle}</div>
          </div>
        )}
      </div>
    </>
  );
}

/** Shown to the whole table when someone runs out of chips. The chat and header stay usable. */
function PenaltyOverlay() {
  const penalty = useGame((s) => s.penalty);
  if (!penalty) return null;
  const names = penalty.players.map((p) => p.nickname);
  return (
    <div className="pointer-events-none absolute inset-0 z-[15] flex animate-fade flex-col bg-[radial-gradient(circle_at_50%_55%,#3a2a12e6,#0a0807f2_70%)] pt-14" style={{ paddingLeft: insets.left }}>
      <div role="status" className="px-3 text-center">
        <div className="font-display text-[clamp(24px,4.6vh,44px)] leading-tight text-brass">Out of chips!</div>
        <div className="text-sm font-medium">{names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} have` : `${names[0]} has`} to eat it</div>
      </div>
      <div className="relative min-h-0 grow"><SceneGuard quiet><Suspense fallback={null}><PenaltyScene penalty={penalty} /></Suspense></SceneGuard></div>
    </div>
  );
}

export function GameScreen({ view, open }: { view: RoomView; open: (m: 'settings' | 'rules') => void }) {
  const chatOpen = useGame((s) => s.chatOpen), unread = useGame((s) => s.unread), link = useGame((s) => s.link);
  const [list, setList] = useState(false), [leaving, setLeaving] = useState(false);
  const bar = useRef<HTMLDivElement>(null), side = useRef<HTMLDivElement>(null);
  const me = view.seats[view.mySeat];
  const waiting = view.phase === 'waiting';
  const small = innerWidth < 1000;

  useEffect(() => { void loadPenalty(); }, []); // ready before anyone needs it
  useEffect(() => { audio.startMusic(); return () => audio.stopMusic(); }, []);
  useEffect(() => { // keep the table clear of the HUD
    const measure = () => { insets.bottom = (bar.current?.offsetHeight ?? 0) + 4; insets.left = side.current && innerWidth >= 1000 ? side.current.offsetWidth + 12 : 0; };
    measure();
    const o = new ResizeObserver(measure);
    if (bar.current) o.observe(bar.current);
    addEventListener('resize', measure);
    return () => { o.disconnect(); removeEventListener('resize', measure); };
  }, [chatOpen, waiting]);
  const toggleChat = () => useGame.setState({ chatOpen: !chatOpen, unread: 0 });
  if (!me) return null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0a0807]">
      <SceneGuard><Suspense fallback={<div className="absolute inset-0 grid place-items-center text-muted">Setting the table…</div>}><Scene /></Suspense></SceneGuard>
      <div className="pointer-events-none absolute inset-0 select-none overflow-hidden">
        {[0, 1, 2, 3, 4, 5].map((rel) => <SeatPlate key={rel} view={view} rel={rel} />)}
        <Pot view={view} />
        <BannerView shifted={chatOpen && !small} />
      </div>
      <PenaltyOverlay />
      {waiting && <WaitingPanel view={view} />}

      <header className="absolute inset-x-0 top-0 z-30 flex items-center gap-2 p-2">
        <button className="btn btn-quiet h-10 px-3 text-sm" onClick={() => setLeaving(true)}>{ICONS.exit}<span className="max-sm:sr-only">Leave</span></button>
        <div className="relative">
          <button className="btn btn-quiet h-10 px-3 text-sm" aria-expanded={list} onClick={() => setList(!list)}><b className="tracking-widest">{view.code}</b><span className="text-muted tabular-nums">{view.seats.filter(Boolean).length}/6</span></button>
          {list && <div className="absolute left-0 top-12 w-64 animate-rise rounded-2xl border border-line bg-panel p-4"><PlayerList view={view} /></div>}
        </div>
        <span className="ml-auto" />
        <Reactions />
        <button className="btn btn-quiet relative h-10 px-3" aria-label={chatOpen ? 'Hide chat' : 'Show chat'} aria-pressed={chatOpen} onClick={toggleChat}>{ICONS.chat}
          {unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-ruby px-1 text-xs font-bold">{unread}</span>}</button>
        <button className="btn btn-quiet h-10 px-3 max-sm:hidden" aria-label="Poker rules" onClick={() => open('rules')}>{ICONS.rules}</button>
        <button className="btn btn-quiet h-10 px-3" aria-label="Settings" onClick={() => open('settings')}>{ICONS.gear}</button>
      </header>

      {chatOpen && (
        <div ref={side} className={small ? 'absolute inset-x-2 top-14 z-20 h-[38dvh]' : 'absolute bottom-3 left-3 z-20 h-[min(420px,50dvh)] w-64'}><ChatPanel myId={me.playerId} /></div>
      )}
      <div ref={bar} className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 ${chatOpen && !small ? 'pl-[276px]' : ''}`}>{!waiting && <ActionBar view={view} />}</div>

      {link !== 'online' && link !== 'replaced' && <div role="status" className="absolute inset-x-0 top-16 z-40 mx-auto w-fit rounded-full bg-[#5a3a12] px-4 py-2 text-sm font-semibold">Connection lost. Reconnecting…</div>}
      {leaving && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setLeaving(false)}>
          <div role="alertdialog" aria-label="Leave the table" className="w-full max-w-xs rounded-2xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-xl">Leave the table?</p>
            <p className="mt-1 text-sm text-muted">{me.inHand && !waiting ? 'Your hand will be folded when it is your turn.' : 'You can come back with the same code.'}</p>
            <div className="mt-4 flex gap-2"><button className="btn btn-quiet grow" onClick={() => setLeaving(false)}>Stay</button><button className="btn grow bg-ruby hover:bg-[#e2434d]" onClick={() => void leaveRoom()}>Leave</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
