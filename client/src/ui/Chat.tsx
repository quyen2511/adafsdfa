import { type FormEvent, useEffect, useRef, useState } from 'react';
import { CHAT_MAX, EMOJIS, STICKERS } from '@poker/shared';
import { request } from '../state/net';
import { useGame } from '../state/store';
import { Avatar, ICONS, emojiSrc } from './bits';

export function Reactions() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', close);
    return () => removeEventListener('pointerdown', close);
  }, [open]);
  const react = (p: Parameters<typeof request<'chat:react'>>[1]) => { setOpen(false); void request('chat:react', p); };
  return (
    <div ref={box} className="relative">
      <button className="btn btn-quiet h-10 px-3" aria-expanded={open} aria-label="Reactions" onClick={() => setOpen(!open)}>{ICONS.smile}</button>
      {open && (
        <div className="absolute right-0 top-12 z-40 w-64 animate-rise rounded-2xl border border-line bg-panel p-3">
          <div className="grid grid-cols-4 gap-1">
            {EMOJIS.map((e) => <button key={e} aria-label={`Send ${e}`} className="grid place-items-center rounded-xl p-2 hover:bg-raised" onClick={() => react({ kind: 'emoji', id: e })}><img src={emojiSrc(e)} alt="" className="size-8" /></button>)}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 border-t border-line pt-2">
            {STICKERS.map((s) => <button key={s} className="grid place-items-center rounded-xl p-2 text-xs capitalize text-muted hover:bg-raised" onClick={() => react({ kind: 'sticker', id: s })}><img src={`/emoji/s-${s}.svg`} alt="" className="size-11" />{s.replace('-', ' ')}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatPanel({ myId }: { myId: string }) {
  const chat = useGame((s) => s.chat);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.scrollTo({ top: 1e9 }); }, [chat]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    if (!(await request('chat:send', { text: t })).ok) setText((now) => now || t); // keep what was typed
  };
  return (
    <aside aria-label="Chat" className="pointer-events-auto flex h-full min-h-0 flex-col rounded-2xl border border-line bg-panel/92">
      <div ref={list} aria-live="polite" className="min-h-0 grow space-y-2 overflow-y-auto p-3 text-sm">
        {!chat.length && <p className="text-muted">No messages yet. Say hello.</p>}
        {chat.map((m) => (
          <div key={m.id} className="flex gap-2">
            <Avatar id={m.avatar} size={24} />
            <p className="min-w-0 leading-snug [overflow-wrap:anywhere]"><b className={m.playerId === myId ? 'text-brass' : 'text-[#8fd8b6]'}>{m.nickname}</b> {m.text}</p>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-2">
        <input className="field h-9 rounded-lg px-3 text-sm" aria-label="Message" placeholder="Message the table" maxLength={CHAT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-quiet h-9 rounded-lg px-3 text-sm" disabled={!text.trim()}>Send</button>
      </form>
    </aside>
  );
}
