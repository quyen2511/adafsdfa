import { type FormEvent, useState } from 'react';
import { AVATARS, nicknameSchema } from '@poker/shared';
import { createRoom, joinRoom, setProfile } from '../state/net';
import { useGame } from '../state/store';
import { Avatar, CardFace, ICONS } from './bits';

const invited = () => (new URLSearchParams(location.search).get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export function Lobby({ open }: { open: (m: 'settings' | 'rules') => void }) {
  const profile = useGame((s) => s.profile), stats = useGame((s) => s.stats);
  const [name, setName] = useState(profile.nickname);
  const [code, setCode] = useState(invited);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (kind: 'create' | 'join') => {
    const nick = nicknameSchema.safeParse(name);
    if (!nick.success) return setError(nick.error.issues[0]!.message);
    if (kind === 'join' && code.length !== 6) return setError('Room codes have 6 characters');
    setError(null); setBusy(kind); setName(nick.data);
    await setProfile({ ...useGame.getState().profile, nickname: nick.data });
    if ((kind === 'create' ? await createRoom() : await joinRoom(code)) && location.search) history.replaceState(null, '', location.pathname);
    setBusy(null);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void go('join'); };

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10" style={{ background: 'radial-gradient(90% 70% at 50% 0%, #10382a 0%, #0a100e 70%)' }}>
      <div className="w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="mb-5 flex justify-center" aria-hidden>
            <span className="-rotate-12 translate-x-3"><CardFace card="As" width={68} /></span>
            <span className="-translate-x-3 rotate-12"><CardFace card="Kh" width={68} /></span>
          </div>
          <h1 className="font-display text-4xl">Hold'em Table</h1>
          <p className="mt-2 text-muted">Private six-seat poker with friends. Free chips, real players.</p>
        </div>

        <div className="space-y-4 rounded-2xl border border-line bg-panel/90 p-5">
          <div className="flex items-end gap-3">
            <button aria-label="Change avatar" aria-expanded={picking} onClick={() => setPicking(!picking)} className="rounded-full ring-2 ring-brass/70 ring-offset-2 ring-offset-panel transition hover:ring-brass">
              <Avatar id={profile.avatar} size={56} />
            </button>
            <label className="grow">
              <span className="mb-1.5 block text-sm text-muted">Nickname</span>
              <input className="field" value={name} maxLength={16} autoComplete="off" autoFocus={!name} placeholder="What should we call you?" onChange={(e) => { setName(e.target.value); setError(null); }} />
            </label>
          </div>
          {picking && (
            <div className="grid animate-rise grid-cols-6 gap-2">
              {AVATARS.map((a) => (
                <button key={a} aria-label={a} aria-pressed={a === profile.avatar} onClick={() => { void setProfile({ ...profile, avatar: a }); setPicking(false); }}
                  className={`grid place-items-center rounded-full ${a === profile.avatar ? 'ring-2 ring-brass' : 'opacity-75 hover:opacity-100'}`}><Avatar id={a} size={46} /></button>
              ))}
            </div>
          )}
          <button className="btn btn-brass w-full" disabled={!!busy} onClick={() => void go('create')}>{busy === 'create' ? 'Creating…' : 'Create room'}</button>
          <form onSubmit={submit} className="flex gap-2">
            <input aria-label="Room code" className="field font-semibold uppercase tracking-[.2em] placeholder:font-normal placeholder:normal-case placeholder:tracking-normal" placeholder="Room code" maxLength={6} autoComplete="off" spellCheck={false}
              value={code} onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setError(null); }} />
            <button className="btn btn-quiet shrink-0" disabled={!!busy}>{busy === 'join' ? 'Joining…' : 'Join room'}</button>
          </form>
          {error && <p role="alert" className="text-sm text-[#ff9a9a]">{error}</p>}
        </div>

        {!!stats?.handsPlayed && (
          <p className="mt-4 text-center text-sm text-muted">{stats.handsPlayed} hands played, {stats.handsWon} won. Biggest pot {stats.biggestPot.toLocaleString()}.</p>
        )}
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn h-10 px-3 text-muted hover:text-ivory" onClick={() => open('rules')}>{ICONS.rules} Poker rules</button>
          <button className="btn h-10 px-3 text-muted hover:text-ivory" onClick={() => open('settings')}>{ICONS.gear} Settings</button>
        </div>
      </div>
    </main>
  );
}
