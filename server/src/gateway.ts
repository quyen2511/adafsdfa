import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { type Avatar, type ClientEvent, type ClientToServer, type Replies, type ServerToClient, schemas } from '@poker/shared';
import type { z } from 'zod';
import type { Store } from './db/store';
import { RuleError } from './engine/hand';
import { BucketMap } from './rateLimit';
import { Room, TIMING, type Timing } from './room';

type Sock = Socket<ClientToServer, ServerToClient>;
interface Session { id: string; nickname: string; avatar: Avatar; socket: Sock; room: Room | null }

// No 0/O, 1/I/L: codes get read aloud.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export class Gateway {
  readonly rooms = new Map<string, Room>();
  /** Which room each player has a seat in, also while they are offline. */
  private readonly roomOf = new Map<string, Room>();
  private readonly sessions = new Map<string, Session>();
  private readonly messages = new BucketMap(40, 20);
  private readonly helloes = new BucketMap(30, 1);
  private readonly badCodes = new BucketMap(15, 0.2);
  private readonly chatRate = new BucketMap(5, 0.7);
  private readonly reactRate = new BucketMap(5, 1);
  private readonly lastText = new Map<string, { text: string; at: number }>();
  private chatId = 0;

  constructor(
    io: Server<ClientToServer, ServerToClient>,
    private readonly store: Store,
    private readonly options: { trustProxy: boolean; timing?: Timing },
  ) {
    io.on('connection', (socket) => this.onConnection(socket));
  }

  private address(socket: Sock): string {
    const forwarded = this.options.trustProxy && socket.handshake.headers['x-forwarded-for'];
    return (forwarded ? String(forwarded).split(',').at(-1)!.trim() : '') || socket.handshake.address;
  }

  private onConnection(socket: Sock): void {
    const ip = this.address(socket);
    let session: Session | null = null;
    let greeting = false;

    /** Validates, rate limits, runs and always answers. */
    const on = <E extends ClientEvent>(
      event: E,
      handler: (p: z.output<(typeof schemas)[E]>) => Promise<Replies[E]> | Replies[E],
    ) => {
      const listener = async (raw: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (r: object) => void) : () => {};
        try {
          if (!this.messages.take(socket.id)) throw new RuleError('Slow down a little');
          const parsed = schemas[event].safeParse(raw);
          if (!parsed.success) throw new RuleError(parsed.error.issues[0]?.message ?? 'Invalid message');
          reply({ ok: true, ...(await handler(parsed.data as z.output<(typeof schemas)[E]>)) });
        } catch (e) {
          if (!(e instanceof RuleError)) console.error(`[${event}]`, e);
          reply({ ok: false, error: e instanceof RuleError ? e.message : 'Something went wrong on the server' });
        }
      };
      (socket as unknown as { on(e: string, l: typeof listener): void }).on(event, listener);
    };
    const me = (): Session => {
      if (!session || this.sessions.get(session.id) !== session) throw new RuleError('Please reconnect first');
      return session;
    };
    const myRoom = () => {
      const s = me();
      if (!s.room) throw new RuleError('You are not in a room');
      return { s, room: s.room };
    };

    on('hello', async (p) => {
      if (session || greeting) throw new RuleError('Already signed in');
      if (!this.helloes.take(ip)) throw new RuleError('Too many attempts, try again in a minute');
      greeting = true;
      try {
        let id = p.token ? await this.store.findPlayer(p.token) : null;
        let token = p.token ?? '';
        // A second tab that did not ask to take over becomes a separate guest.
        if (id && this.sessions.has(id) && !p.takeover) id = null;
        if (id) await this.store.updateProfile(id, p.nickname, p.avatar);
        else ({ id, token } = await this.store.createPlayer(p.nickname, p.avatar));
        const stats = await this.store.stats(id);
        if (!socket.connected) throw new RuleError('Connection closed');

        const old = this.sessions.get(id);
        const held = this.roomOf.get(id);
        // The seat may have been released while the player was away.
        const room = held && held.seatOf(id) >= 0 ? held : null;
        session = { id, nickname: p.nickname, avatar: p.avatar, socket, room };
        this.sessions.set(id, session);
        if (old) { old.socket.emit('session:replaced'); old.socket.disconnect(true); }
        if (room) {
          room.updateProfile(id, p.nickname, p.avatar);
          room.connect(id);
          socket.emit('chat:history', room.chat);
        }
        return { token, playerId: id, roomCode: room?.code ?? null, stats };
      } finally {
        greeting = false;
      }
    });

    on('profile', async (p) => {
      const s = me();
      Object.assign(s, p);
      s.room?.updateProfile(s.id, p.nickname, p.avatar);
      await this.store.updateProfile(s.id, p.nickname, p.avatar);
      return {};
    });

    on('room:create', () => {
      const s = me();
      if (s.room) throw new RuleError('Leave your current room first');
      if (this.rooms.size >= 5000) throw new RuleError('The server is full, try again later');
      const room = this.createRoom();
      this.enter(s, room);
      return { code: room.code };
    });

    on('room:join', (p) => {
      const s = me();
      if (s.room?.code === p.code) return { code: p.code };
      if (s.room) throw new RuleError('Leave your current room first');
      const room = this.rooms.get(p.code);
      if (!room) {
        throw new RuleError(this.badCodes.take(ip) ? 'No room has that code' : 'Too many wrong codes, wait a moment');
      }
      this.enter(s, room);
      return { code: room.code };
    });

    on('room:leave', async () => {
      const { s, room } = myRoom();
      s.room = null;
      this.roomOf.delete(s.id);
      room.leave(s.id);
      return { stats: await this.store.stats(s.id) };
    });

    on('game:start', () => { const { s, room } = myRoom(); room.start(s.id); return {}; });
    on('game:action', (p) => { const { s, room } = myRoom(); room.act(s.id, p.turnId, p.type, p.amount); return {}; });

    on('chat:send', (p) => {
      const { s, room } = myRoom();
      const last = this.lastText.get(s.id);
      if (last && last.text === p.text && Date.now() - last.at < 10_000) throw new RuleError('You just said that');
      if (!this.chatRate.take(s.id)) throw new RuleError('You are sending messages too fast');
      this.lastText.set(s.id, { text: p.text, at: Date.now() });
      const m = { id: ++this.chatId, playerId: s.id, nickname: s.nickname, avatar: s.avatar, text: p.text, at: Date.now() };
      room.chat.push(m);
      if (room.chat.length > 50) room.chat.shift();
      this.toRoom(room, (o) => o.emit('chat:message', m));
      return {};
    });

    on('chat:react', (p) => {
      const { s, room } = myRoom();
      if (!this.reactRate.take(s.id)) throw new RuleError('Easy on the reactions');
      this.toRoom(room, (o) => o.emit('chat:reaction', { seat: room.seatOf(s.id), ...p }));
      return {};
    });

    socket.on('disconnect', () => {
      if (!session || this.sessions.get(session.id) !== session) return; // replaced by a newer tab
      this.sessions.delete(session.id);
      this.lastText.delete(session.id);
      session.room?.disconnect(session.id);
    });
  }

  private toRoom(room: Room, fn: (socket: Sock) => void): void {
    for (const seat of room.seats) {
      const s = seat && this.sessions.get(seat.playerId);
      if (s && s.room === room) fn(s.socket);
    }
  }

  private enter(s: Session, room: Room): void {
    s.room = room;
    this.roomOf.set(s.id, room);
    try {
      room.join(s);
    } catch (e) {
      s.room = null;
      this.roomOf.delete(s.id);
      throw e;
    }
    s.socket.emit('chat:history', room.chat);
  }

  private createRoom(): Room {
    let code: string;
    do code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = new Room(code, {
      update: (playerId, update) => {
        const s = this.sessions.get(playerId);
        if (s?.room === room) s.socket.emit('room:update', update);
      },
      handOver: (record) => { this.store.recordHand(record).catch((e) => console.error('[db] recordHand', e)); },
      empty: () => {
        this.rooms.delete(code);
        for (const [id, r] of this.roomOf) if (r === room) this.roomOf.delete(id);
        for (const s of this.sessions.values()) if (s.room === room) s.room = null;
      },
    }, this.options.timing ?? TIMING);
    this.rooms.set(code, room);
    return room;
  }
}
