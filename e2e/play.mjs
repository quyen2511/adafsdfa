// Plays real games through the interface in three separate browsers and checks what each one sees.
// Only the first draws the 3D table; without a graphics card three would starve each other.
// npm run build && npm run test:e2e
import { launch, sleep, startServer, until } from './lib.mjs';

const HANDS = Number(process.env.HANDS ?? 5);
const srv = await startServer(4200 + Math.floor(Math.random() * 700)), [browser, plain] = await Promise.all([launch(), launch(false)]);
const errors = [];
let failed = false;
const check = (ok, what) => { console.log(ok ? '  ok  ' : ' FAIL ', what); if (!ok) failed = true; };

async function player(name, i) {
  const context = await (i ? plain : browser).newContext({ viewport: { width: 560, height: 420 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => (i && e.message.includes('WebGL')) || errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !(i && m.text().includes('WebGL'))) errors.push(`${name}: ${m.text()}`); });
  await page.addInitScript(() => localStorage.setItem('poker.settings', JSON.stringify({ quality: 'low', music: 0, sfx: 0 })));
  const p = { name, page, context, frames: [], view: null };
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const text = String(payload);
    const at = text.indexOf('["room:update"');
    if (at < 0) return;
    const { view, events } = JSON.parse(text.slice(at))[1];
    p.view = view; p.at = Date.now(); p.frames.push({ view, events });
  }));
  return p;
}
const button = (p, name) => p.page.getByRole('button', { name });
const mine = (p) => p.view?.turn?.seat === p.view?.mySeat && p.view.turn?.legal;

try {
  const [a, b, c] = await Promise.all(['Anna', 'Binh', 'Chi'].map(player));
  await a.page.goto(srv.url);
  await a.page.getByLabel('Nickname').fill('Anna');
  await button(a, 'Create room').click();
  await until('room', () => a.view);
  const code = a.view.code;
  check(await button(a, 'Start game').isDisabled(), 'one player cannot start');
  await Promise.all([b, c].map(async (p, i) => {
    await p.page.goto(i ? `${srv.url}/?room=${code}` : srv.url); // one types the code, one uses the invite link
    await p.page.getByLabel('Nickname').fill(p.name);
    if (!i) await p.page.getByLabel('Room code').fill(code.toLowerCase());
    await button(p, 'Join room').click();
    await until('joined', () => p.view);
  }));
  check(await button(b, 'Start game').count() === 0, 'guests have no start button');
  await button(a, 'Start game').click();
  await until('first hand', () => c.view.phase === 'preflop');

  await b.page.getByText('The 3D table could not start').waitFor();
  check(true, 'a browser without WebGL gets an explanation and can still play');
  await button(b, 'Show chat').click();
  await b.page.getByLabel('Message', { exact: true }).fill('hello <img src=x onerror=alert(1)>');
  await button(b, /^Send$/).click();
  await button(a, 'Show chat').click();
  await a.page.getByText('hello <img src=x').waitFor();
  check(true, 'chat arrives as plain text');
  await button(a, 'Hide chat').click(); await button(b, 'Hide chat').click();
  await button(c, 'Reactions').click(); await button(c, /bluff/i).click();
  await a.page.getByText('Bluff?').waitFor({ state: 'attached' });
  check(true, 'stickers reach the other players');

  const seen = new Set();
  let reloaded = false, presets = false, clicks = 0;
  const end = Date.now() + 150_000;
  while (a.view.handNo <= HANDS && Date.now() < end) {
    const p = [a, b, c].find(mine);
    if (!p) { await sleep(60); continue; }
    if (a.view.handNo === 2 && !reloaded) { // reload in the middle of a hand
      reloaded = true;
      const before = a.view.seats[a.view.mySeat].cards.join();
      a.view = null;
      await a.page.reload();
      await until('back at the table', () => a.view);
      check(a.view.seats[a.view.mySeat]?.cards?.join() === before, 'a reload returns to the same seat and cards');
      check(!a.view.seats[a.view.mySeat].isHost, 'the host role moved on while away');
      continue;
    }
    const l = p.view.turn.legal, id = p.view.turn.turnId;
    let kind = l.canCheck ? 'Check' : 'Call';
    const roll = Math.random();
    const fresh = p.view.turn.remainingMs > 14_000 && Date.now() - p.at < 1500; // enough time left to look closely
    if (l.minRaiseTo && !presets && l.maxRaiseTo > 300 && fresh) {
      const high = Math.max(...p.view.seats.map((s) => s?.bet ?? 0)), pot = p.view.potTotal + l.callAmount;
      const results = [];
      for (const [label, f] of [['½ Pot', 0.5], ['¾ Pot', 0.75], ['Pot', 1]]) {
        const want = Math.min(l.maxRaiseTo, Math.max(l.minRaiseTo, Math.round(high + pot * f)));
        const field = p.page.getByLabel('Bet amount');
        let got = 0;
        try {
          await p.page.getByRole('button', { name: label, exact: true }).click({ timeout: 3000 });
          for (let n = 0; n < 20 && got !== want; n++) { got = Number(await field.inputValue({ timeout: 1000 })); if (got !== want) await sleep(50); }
        } catch { /* the turn ended; judged below */ }
        results.push([label, want, got]);
      }
      if (p.view.turn?.turnId !== id) continue; // too slow, look again on a later turn
      for (const [label, want, got] of results) check(got === want, `${label} bet is ${want}${got === want ? '' : `, page says ${got}`}`);
      presets = true; kind = 'Raise';
    } else if (l.canAllIn && roll < 0.22) kind = 'All-in';
    else if (l.minRaiseTo && roll < 0.4) kind = 'Raise';
    else if (!l.canCheck && roll < 0.5) kind = 'Fold';
    if (p.view.turn?.turnId !== id) continue; // the clock ran out while we were looking
    const target = kind === 'Raise' ? button(p, /^(Raise to|Bet) ?\d/) : button(p, new RegExp(`^${kind}`));
    try { await target.dblclick({ timeout: 12000 }); } catch { if (p.view.turn?.turnId === id) throw new Error(`${p.name}: ${kind} could not be pressed`); }
    clicks++; seen.add(kind);
    await until('turn passes', () => p.view.turn?.turnId !== id, 5000);
  }
  check(a.view.handNo > HANDS, `${HANDS} hands played with ${clicks} decisions (${[...seen].join(', ')}), every click a double click`);

  check(presets, 'quick bets were checked');
  // What the network actually carried.
  let leaks = 0, broken = 0, rebuys = 0;
  for (const p of [a, b, c]) for (const { view, events } of p.frames) {
    if (view.phase !== 'showdown' && view.seats.some((s, i) => s?.cards && i !== view.mySeat)) leaks++;
    if (view.seats.filter(Boolean).length === 3 && !view.winners) {
      const sum = view.seats.reduce((n, s) => n + (s?.chips ?? 0), 0) + view.potTotal;
      if ((sum - 3000) % 1000 !== 0 || sum < 3000) broken++;
    }
    if (p === c) rebuys += events.filter((e) => e.t === 'rebuy').length;
  }
  check(leaks === 0, 'no message carried another player\'s cards before showdown');
  check(broken === 0, `chips always add up (${rebuys} automatic rebuys)`);

  const actor = await until('a turn', () => [a, b, c].find(mine));
  const id = actor.view.turn.turnId, began = Date.now();
  await until('the clock', () => actor.view.turn?.turnId !== id, 20_000);
  const waited = (Date.now() - began) / 1000;
  check(waited > 13 && waited < 16.5, `an idle turn ended by itself after ${waited.toFixed(1)} s`);

  await button(c, 'Leave').click();
  await c.page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
  await c.page.getByRole('button', { name: 'Create room' }).waitFor();
  await until('seat to free up', () => a.view.seats.filter(Boolean).length === 2, 60_000);
  check(true, 'leaving returns to the lobby and frees the seat');
  check(errors.length === 0, `no browser errors${errors.length ? `: ${[...new Set(errors)].join(' | ')}` : ''}`);
} catch (e) { failed = true; console.error(e); console.error('errors', errors); let n = 0; for (const x of [...browser.contexts(), ...plain.contexts()]) await x.pages()[0].screenshot({ path: `/tmp/fail${n++}.png` }); } finally { await browser.close(); await plain.close(); srv.stop(); }
process.exit(failed ? 1 : 0);
