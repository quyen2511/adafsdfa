import { STARTING_STACK, TURN_MS } from '@poker/shared';
import { audio } from '../audio/engine';
import type { Quality } from '../state/settings';
import { useGame } from '../state/store';
import { CardFace, Modal } from './bits';

function Volume({ label, value, onChange, onRelease }: { label: string; value: number; onChange: (v: number) => void; onRelease?: () => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="block">
      <span className="flex justify-between text-sm"><span>{label}</span><span className="text-muted tabular-nums">{pct === 0 ? 'Off' : `${pct}%`}</span></span>
      <input type="range" min={0} max={100} value={pct} style={{ '--fill': `${pct}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value) / 100)} onPointerUp={onRelease} />
    </label>
  );
}
export function SettingsModal({ onClose }: { onClose: () => void }) {
  const settings = useGame((s) => s.settings), set = useGame((s) => s.setSettings);
  const options: [Quality, string, string][] = [['low', 'Low', 'No shadows or glow, for older computers'], ['medium', 'Medium', 'Shadows and glow'], ['high', 'High', 'Sharper shadows and contact shading']];
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="space-y-5">
        <Volume label="Music" value={settings.music} onChange={(music) => set({ music })} />
        <Volume label="Sound effects" value={settings.sfx} onChange={(sfx) => set({ sfx })} onRelease={() => audio.chip(3)} />
        <fieldset>
          <legend className="mb-2 text-sm">Graphics quality</legend>
          <div className="grid grid-cols-3 gap-2">
            {options.map(([id, name]) => (
              <button key={id} aria-pressed={settings.quality === id} onClick={() => set({ quality: id })} className={`btn ${settings.quality === id ? 'btn-brass' : 'btn-quiet'}`}>{name}</button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{options.find(([id]) => id === settings.quality)?.[2]}</p>
        </fieldset>
      </div>
    </Modal>
  );
}

const HANDS: [string, string, string][] = [
  ['Royal Flush', 'Ts Js Qs Ks As', 'Ten to ace in one suit'], ['Straight Flush', '5h 6h 7h 8h 9h', 'Five in a row in one suit'],
  ['Four of a Kind', 'Qs Qh Qd Qc 4s', 'Four cards of one rank'], ['Full House', 'Ks Kh Kd 7c 7s', 'Three of a kind and a pair'],
  ['Flush', '2d 6d 9d Jd Ad', 'Five cards of one suit'], ['Straight', '4c 5d 6h 7s 8c', 'Five in a row, any suits. Ace can be low'],
  ['Three of a Kind', '8s 8d 8h Kc 3d', 'Three cards of one rank'], ['Two Pair', 'Jh Jc 5s 5d Ac', 'Two different pairs'],
  ['One Pair', 'Ah Ad 9c 6s 2h', 'Two cards of one rank'], ['High Card', 'Kd Jc 8h 5s 3c', 'Nothing else: highest card plays'],
];
export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Poker rules" onClose={onClose} wide>
      <div className="space-y-6 text-[15px] leading-relaxed">
        <section>
          <h3 className="mb-2 font-display text-lg text-brass">Hand rankings, best first</h3>
          <ol className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {HANDS.map(([name, cards, text]) => (
              <li key={name} className="flex items-center gap-3">
                <span className="flex">{cards.split(' ').map((c, i) => <span key={c} style={{ marginLeft: i ? -12 : 0 }}><CardFace card={c} width={36} /></span>)}</span>
                <span className="leading-tight"><b className="block">{name}</b><span className="text-sm text-muted">{text}</span></span>
              </li>
            ))}
          </ol>
        </section>
        <section className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 font-display text-lg text-brass">How a hand plays</h3>
            <p>Everyone gets two private cards. Five shared cards are dealt face up: three on the flop, then the turn, then the river. There is a betting round before the flop and after each deal.</p>
            <p className="mt-2">Make the best five-card hand from any of the seven cards. Last player standing, or best hand at showdown, wins the pot. Equal hands split it.</p>
          </div>
          <div>
            <h3 className="mb-2 font-display text-lg text-brass">At this table</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>Blinds are always 5 and 10.</li>
              <li>A raise must be at least as big as the last one.</li>
              <li>You have {TURN_MS / 1000} seconds to act. After that you check if you can, or fold.</li>
              <li>If you go all-in for less than a bet, you can only win the part you matched. The rest goes to a side pot.</li>
              <li>Lose everything and you get {STARTING_STACK.toLocaleString()} new chips for the next hand.</li>
              <li>Chips are free and have no cash value.</li>
            </ul>
          </div>
        </section>
      </div>
    </Modal>
  );
}
