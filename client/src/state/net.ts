import { type Socket, io } from 'socket.io-client';
import type { Ack, ClientEvent, ClientToServer, Payload, Replies, ServerToClient } from '@poker/shared';
import { director } from './director';
import { type Profile, loadToken, saveProfile, saveToken } from './settings';
import { useGame } from './store';

const socket: Socket<ServerToClient, ClientToServer> = io(import.meta.env.VITE_SERVER_URL ?? undefined, {
  autoConnect: false, transports: ['websocket', 'polling'], reconnectionDelay: 400, reconnectionDelayMax: 3000,
});
let ready: Promise<boolean> | null = null;

export async function send<E extends ClientEvent>(event: E, payload: Payload<E>): Promise<Ack<Replies[E]>> {
  try {
    return (await (socket.timeout(6000) as unknown as { emitWithAck(e: string, p: unknown): Promise<unknown> })
      .emitWithAck(event, payload)) as Ack<Replies[E]>;
  } catch {
    return { ok: false, error: 'The server did not answer. Check your connection.' };
  }
}

/** Sends and shows the server's reason if it says no. */
export async function request<E extends ClientEvent>(event: E, payload: Payload<E>) {
  const r = await send(event, payload);
  if (!r.ok) useGame.getState().toast(r.error, 'error');
  return r;
}

async function hello(): Promise<boolean> {
  const { profile } = useGame.getState();
  const r = await send('hello', { ...loadToken(), ...profile });
  if (!r.ok) {
    useGame.getState().toast(r.error, 'error');
    socket.disconnect(); // start clean next time
    if (useGame.getState().view) setTimeout(() => socket.connect(), 3000);
    return false;
  }
  saveToken(r.token);
  // The seat may be gone after a long absence or a server restart.
  if (!r.roomCode && useGame.getState().view) { leaveLocally(); useGame.getState().toast('Your room has closed'); }
  useGame.setState({ link: 'online', stats: r.stats });
  return true;
}

function leaveLocally() {
  director.reset();
  useGame.setState({ view: null, chat: [], unread: 0, reactions: [], banner: null, penalty: null, resultShown: false });
}

/** Connects as a guest. Safe to call repeatedly. */
export function connect(): Promise<boolean> {
  if (socket.connected && ready) return ready;
  return new Promise((resolve) => {
    useGame.setState({ link: 'connecting' });
    const timer = setTimeout(() => { useGame.getState().toast('Cannot reach the server', 'error'); resolve(false); }, 8000);
    socket.once('connect', () => { clearTimeout(timer); void ready!.then(resolve); });
    socket.connect();
  });
}

socket.on('connect', () => { ready = hello(); });
socket.on('disconnect', (reason) => {
  ready = null;
  if (useGame.getState().link === 'replaced') return;
  useGame.setState({ link: 'offline' });
  if (reason === 'io server disconnect') setTimeout(() => { if (useGame.getState().link !== 'replaced') socket.connect(); }, 500);
});
socket.on('session:replaced', () => { useGame.setState({ link: 'replaced' }); });
socket.on('room:update', (u) => {
  const prev = useGame.getState().view;
  useGame.setState({ view: u.view, turnEndsAt: performance.now() + (u.view.turn?.remainingMs ?? 0) });
  director.play(prev, u.view, u.events);
});
socket.on('chat:history', (chat) => useGame.setState({ chat }));
socket.on('chat:message', (m) => {
  useGame.setState((s) => ({ chat: [...s.chat.slice(-99), m], unread: s.chatOpen ? 0 : s.unread + 1 }));
  director.message(m);
});
let key = 0;
socket.on('chat:reaction', (r) => {
  const live = { ...r, key: ++key };
  // One reaction per seat at a time.
  useGame.setState((s) => ({ reactions: [...s.reactions.filter((x) => x.seat !== r.seat), live] }));
  setTimeout(() => useGame.setState((s) => ({ reactions: s.reactions.filter((x) => x.key !== live.key) })), 2800);
  director.reaction();
});

/** Saves the profile here and on the server if connected. */
export async function setProfile(profile: Profile): Promise<void> {
  saveProfile(profile);
  useGame.setState({ profile });
  if (socket.connected && ready) await request('profile', profile);
}
export async function createRoom() { return (await connect()) && (await request('room:create', {})).ok; }
export async function joinRoom(code: string) { return (await connect()) && (await request('room:join', { code })).ok; }
export async function leaveRoom() {
  const r = await request('room:leave', {});
  leaveLocally();
  if (r.ok) useGame.setState({ stats: r.stats });
}
/** Takes this guest back from the other tab. */
export function resume() { useGame.setState({ link: 'connecting' }); socket.connect(); }
export const hasIdentity = () => !!loadToken().token;
