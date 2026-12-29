import { useEffect, useState } from 'react';
import { connect, hasIdentity, resume } from '../state/net';
import { useGame } from '../state/store';
import { GameScreen } from './GameScreen';
import { Lobby } from './Lobby';
import { RulesModal, SettingsModal } from './Modals';

export function App() {
  const view = useGame((s) => s.view), link = useGame((s) => s.link), toasts = useGame((s) => s.toasts);
  const [modal, setModal] = useState<'settings' | 'rules' | null>(null);
  useEffect(() => {
    // Returning guests go straight back to the room they were in.
    if (hasIdentity() && useGame.getState().profile.nickname) void connect();
    const t = setTimeout(() => void import('../scene/Scene'), 1500); // warm up the table while in the lobby
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      {view ? <GameScreen view={view} open={setModal} /> : <Lobby open={setModal} />}
      {modal === 'settings' && <SettingsModal onClose={() => setModal(null)} />}
      {modal === 'rules' && <RulesModal onClose={() => setModal(null)} />}
      {link === 'replaced' && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/90 p-4 text-center">
          <div><p className="font-display text-2xl">You are playing in another tab</p><p className="mb-5 mt-1 text-muted">Only one tab at a time can use this seat.</p><button className="btn btn-brass" onClick={resume}>Play here instead</button></div>
        </div>
      )}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`animate-rise rounded-full px-4 py-2 text-sm font-medium shadow-lg shadow-black/40 ${t.tone === 'error' ? 'bg-[#6b1f25]' : 'bg-raised'}`}>{t.text}</div>)}
      </div>
    </>
  );
}
