import type { AddressInfo } from 'node:net';
import { type Socket, io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RoomUpdate, RoomView } from '@poker/shared';
import { createApp } from '../src/app';
import { type Driver, postgresDriver, sqliteDriver } from '../src/db/drivers';
import { Store } from '../src/db/store';
import { TIMING } from '../src/room';

const FAST = { ...TIMING, turn: 400, dealBase: 5, dealPerCard: 0, streetEnd: 5, boardCard: 5, allInBoard: 5, leaverFold: 5, resultFold: 40, resultShowdown: 60, bust: 60, seatHold: 600 };

type Reply = { ok: boolean; error?: string; code: string; token: string; playerId: string; roomCode: string | null };
class Client {
  view: RoomView | null = null;
  updates: RoomUpdate[] = [];
  chat: unknown[] = [];
  replaced = false;
  id = '';
  token = '';
  private constructor(readonly s: Socket) {
    s.on('room:update', (u: RoomUpdate) => { this.updates.push(u); this.view = u.view; });
    s.on('chat:message', (m) => this.chat.push(m));
    s.on('chat:reaction', (m) => this.chat.push(m));
    s.on('session:replaced', () => { this.replaced = true; });
  }
  static async open(url: string, nickname: string, token?: string, takeover = true) {
    const c = new Client(io(url, { transports: ['websocket'], forceNew: true, reconnection: false }));
    all.push(c);
    const r = await c.send('hello', { nickname, avatar: 'fox', token, takeover });
    expect(r.ok).toBe(true);
    c.id = r.playerId; c.token = r.token;
    return Object.assign(c, { hello: r });
  }
  send(e: string, p: unknown = {}): Promise<Reply> { return this.s.emitWithAck(e, p); }
  act(type: string, amount?: number) { return this.send('game:action', { turnId: this.view!.turn!.turnId, type, amount }); }
  get myTurn() { return !!this.view?.turn && this.view.turn.seat === this.view.mySeat; }
  get me() { return this.view!.seats[this.view!.mySeat]!; }
}
const all: Client[] = [];
const until = async (what: string, f: () => unknown, ms = 3000) => {
  const end = Date.now() + ms;
  while (!f()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 3)); }
};

const drivers: [string, () => Driver][] = [['SQLite', () => sqliteDriver(':memory:')]];
if (process.env.TEST_DATABASE_URL) drivers.push(['PostgreSQL', () => postgresDriver(process.env.TEST_DATABASE_URL!)]);

describe.each(drivers)('server on %s', (_name, driver) => {
  let app: ReturnType<typeof createApp>, store: Store, url: string;
  beforeEach(async () => {
    store = new Store(driver());
    await store.init();
    app = createApp({ store, clientDir: null, corsOrigins: [], trustProxy: false, timing: FAST });
    await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    all.splice(0).forEach((c) => c.s.disconnect());
    for (const r of app.gateway.rooms.values()) r.close();
    await app.io.close();
    await new Promise((r) => setTimeout(r, 30));
    await store.close();
  });
  const table = async (n: number) => {
    const cs: Client[] = [];
    for (let i = 0; i < n; i++) cs.push(await Client.open(url, `Player ${i}`));
    const { code } = await cs[0]!.send('room:create');
    for (const c of cs.slice(1)) expect((await c.send('room:join', { code })).ok).toBe(true);
    return { cs, code };
  };
  const actor = async (cs: Client[]) => { await until('a turn', () => cs.some((c) => c.myTurn)); return cs.find((c) => c.myTurn)!; };

  it('creates and joins rooms, caps them at six, rejects bad codes', async () => {
    const { cs, code } = await table(6);
    expect(code).toMatch(/^[2-9A-Z]{6}$/);
    await until('six seats', () => cs[0]!.view!.seats.every(Boolean));
    const seventh = await Client.open(url, 'Late');
    expect(await seventh.send('room:join', { code })).toMatchObject({ ok: false, error: 'This room is full' });
    expect(await seventh.send('room:join', { code: 'ZZZZZZ' })).toMatchObject({ ok: false, error: 'No room has that code' });
    expect((await seventh.send('room:join', { code: 5 })).ok).toBe(false);
    expect((await seventh.send('game:start')).ok).toBe(false);
  });

  it('only the host starts, and needs two players', async () => {
    const a = await Client.open(url, 'Ann');
    const { code } = await a.send('room:create');
    expect((await a.send('game:start')).error).toMatch(/two connected/);
    const b = await Client.open(url, 'Bob');
    await b.send('room:join', { code });
    expect((await b.send('game:start')).error).toMatch(/Only the host/);
    expect((await a.send('game:start')).ok).toBe(true);
    expect((await a.send('game:start')).ok).toBe(false);
  });

  it('never sends hole cards or upcoming cards to anyone else before showdown', async () => {
    const { cs } = await table(4);
    await cs[0]!.send('game:start');
    const stop = Date.now() + 1500;
    while (Date.now() < stop) {
      const c = cs.find((x) => x.myTurn);
      if (c) await c.act(c.view!.turn!.legal!.canCheck ? 'check' : 'call');
      await new Promise((r) => setTimeout(r, 2));
    }
    let checked = 0, showdowns = 0;
    for (const c of cs) for (const { view, events } of c.updates) {
      if (view.phase === 'showdown') { showdowns++; continue; }
      const own = view.seats[view.mySeat]?.cards ?? [];
      const allowed = new Set([...own, ...view.board]);
      const seen = JSON.stringify({ view, events }).match(/"[2-9TJQKA][cdhs]"/g) ?? [];
      for (const s of seen) expect(allowed.has(s.slice(1, 3))).toBe(true);
      if (own.length) checked++;
      if (view.turn && view.turn.seat !== view.mySeat) expect(view.turn.legal).toBeNull();
    }
    expect(checked).toBeGreaterThan(50);
    expect(showdowns).toBeGreaterThan(0);
  });

  it('accepts one action per turn', async () => {
    const { cs } = await table(3);
    await cs[0]!.send('game:start');
    const a = await actor(cs);
    const replies = await Promise.all([a.act('call'), a.act('call'), a.act('fold')]);
    expect(replies.map((r) => r.ok)).toEqual([true, false, false]);
    const b = await actor(cs.filter((c) => c !== a));
    const outsider = cs.find((c) => c !== b)!;
    expect((await outsider.send('game:action', { turnId: b.view!.turn!.turnId, type: 'fold' })).ok).toBe(false);
    expect((await b.act('raise', 1e9)).ok).toBe(false);
    expect((await b.act('raise', -5)).ok).toBe(false);
    expect(b.myTurn).toBe(true);
  });

  it('the server clock folds when facing a bet and checks when it can', async () => {
    const { cs } = await table(2);
    await cs[0]!.send('game:start');
    const a = await actor(cs), b = cs.find((c) => c !== a)!;
    await a.act('call');
    await until('auto check', () => b.updates.some((u) => u.events.some((e) => e.t === 'action' && e.auto && e.action === 'check')));
    await until('flop turn', () => b.myTurn && b.view!.phase === 'flop');
    await b.act('raise', 50);
    await until('auto fold', () => a.updates.some((u) => u.events.some((e) => e.t === 'action' && e.auto && e.action === 'fold')));
    await until('result', () => a.view!.phase === 'result');
    expect(b.me.chips).toBe(1010);
  });

  it('rebuys a busted player to 1,000 and deals them in again', async () => {
    const { cs } = await table(2);
    await cs[0]!.send('game:start');
    let busted: Client | undefined;
    for (let i = 0; i < 40 && !busted; i++) { // repeats only on a split pot
      const a = await actor(cs); await a.act('allin');
      const b = await actor(cs.filter((c) => c !== a)); await b.act('call');
      await until('showdown', () => cs[0]!.view!.phase === 'showdown' && cs[1]!.view!.phase === 'showdown');
      busted = cs.find((c) => c.me.chips === 0);
    }
    expect(busted!.me.status).toBe('spectating');
    const hand = busted!.view!.handNo;
    await until('next hand', () => busted!.view!.handNo > hand);
    expect(busted!.me.chips + busted!.me.bet).toBe(1000);
    expect(busted!.me).toMatchObject({ status: 'playing', cards: expect.any(Array) });
    expect(busted!.updates.some((u) => u.events.some((e) => e.t === 'rebuy' && e.seats.includes(busted!.view!.mySeat)))).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(await store.stats(busted!.id)).toMatchObject({ rebuys: 1, allIns: expect.any(Number) });
  });

  it('moves the host on disconnect and gives a returning player the same seat and cards', async () => {
    const { cs } = await table(3);
    await cs[0]!.send('game:start');
    await until('cards', () => cs[0]!.view?.phase === 'preflop' && cs[0]!.me.cards);
    const { mySeat, handNo } = cs[0]!.view!, cards = cs[0]!.me.cards;
    cs[0]!.s.disconnect();
    await until('new host', () => cs[1]!.view!.seats.some((s) => s?.isHost && s.seat !== mySeat));
    expect(cs[1]!.view!.seats[mySeat]).toMatchObject({ status: 'disconnected', connected: false, cards: null });
    const back = await Client.open(url, 'Player 0', cs[0]!.token);
    expect(back.hello.roomCode).toBe(cs[1]!.view!.code);
    await until('view', () => back.view);
    expect(back.view).toMatchObject({ mySeat, handNo });
    expect(back.me.cards).toEqual(cards);
    expect(back.me.isHost).toBe(false);
  });

  it('plays on when players vanish or leave, and frees held seats', async () => {
    const { cs } = await table(3);
    await cs[0]!.send('game:start');
    await until('turn', () => cs[2]!.view!.turn);
    const seat0 = cs[0]!.view!.mySeat, seat1 = cs[1]!.view!.mySeat;
    cs[0]!.s.disconnect();
    expect((await cs[1]!.send('room:leave')).ok).toBe(true);
    await until('waiting', () => cs[2]!.view!.phase === 'waiting', 5000);
    expect(cs[2]!.view!.seats[seat1]).toBeNull();
    await until('seat released', () => cs[2]!.view!.seats[seat0] === null);
    expect(cs[2]!.me).toMatchObject({ isHost: true, status: 'waiting' });
    const held = cs[2]!.updates.findLast((u) => u.view.phase === 'waiting' && u.view.seats[seat0])!.view.seats[seat0]!.chips;
    // Coming back restores the old stack and the game resumes by itself.
    await cs[1]!.send('room:join', { code: cs[2]!.view!.code });
    await until('resume', () => cs[1]!.view!.phase === 'preflop');
    const inPlay = cs[1]!.view!.seats.reduce((n, x) => n + (x ? x.chips + x.bet : 0), 0);
    expect(inPlay + held).toBe(3000);
  });

  it('seats a mid-hand joiner as waiting, then deals them in', async () => {
    const { cs, code } = await table(2);
    await cs[0]!.send('game:start');
    await until('turn', () => cs[0]!.view!.turn);
    const late = await Client.open(url, 'Late');
    await late.send('room:join', { code });
    expect(late.me).toMatchObject({ status: 'waiting', chips: 1000, cards: null });
    await (await actor(cs)).act('fold');
    await until('dealt in', () => late.me.status === 'playing');
  });

  it('two tabs: takeover replaces, otherwise a new guest is made', async () => {
    const a = await Client.open(url, 'Ann');
    const other = await Client.open(url, 'Ann', a.token, false);
    expect(other.id).not.toBe(a.id);
    const again = await Client.open(url, 'Ann', a.token, true);
    expect(again.id).toBe(a.id);
    await until('replaced', () => a.replaced);
  });

  it('chat: delivers, blocks repeats and floods, validates reactions', async () => {
    const { cs } = await table(2);
    expect((await cs[0]!.send('chat:send', { text: ' hi <b>there</b> ' })).ok).toBe(true);
    await until('chat', () => cs[1]!.chat.length === 1);
    expect(cs[1]!.chat[0]).toMatchObject({ text: 'hi <b>there</b>', nickname: 'Player 0' });
    expect((await cs[0]!.send('chat:send', { text: 'hi <b>there</b>' })).ok).toBe(false);
    expect((await cs[0]!.send('chat:send', { text: '   ' })).ok).toBe(false);
    expect((await cs[0]!.send('chat:send', { text: 'x'.repeat(201) })).ok).toBe(false);
    const flood = [];
    for (let i = 0; i < 10; i++) flood.push(await cs[0]!.send('chat:send', { text: `m${i}` }));
    expect(flood.filter((r) => r.ok).length).toBeLessThan(6);
    expect((await cs[1]!.send('chat:react', { kind: 'emoji', id: '🔥' })).ok).toBe(true);
    expect((await cs[1]!.send('chat:react', { kind: 'emoji', id: '<img>' })).ok).toBe(false);
  });

  it('removes a room when everyone has left', async () => {
    const { cs } = await table(2);
    await Promise.all(cs.map((c) => c.send('room:leave')));
    expect(app.gateway.rooms.size).toBe(0);
  });
});
