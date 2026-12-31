// Screenshots of the penalty scene after a real all-in: SEATS=3 QUALITY=high SIZE=1100x640 node e2e/bust.mjs
import { mkdirSync } from 'node:fs';
import { launch, sleep, startServer, until, wire } from './lib.mjs';
const dir = 'e2e/shots/bust'; mkdirSync(dir, { recursive: true });
const seats = Number(process.env.SEATS ?? 2), quality = process.env.QUALITY ?? 'low', [width, height] = (process.env.SIZE ?? '1100x640').split('x').map(Number);
const srv = await startServer(4950 + Math.floor(Math.random() * 40)), browser = await launch();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => { failed = true; console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { failed = true; console.log('[console]', m.text()); } });
  await page.addInitScript((q) => localStorage.setItem('poker.settings', JSON.stringify({ quality: q })), quality);
  await page.goto(srv.url);
  await page.getByLabel('Nickname').fill('Nguyễn Quyên');
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = await page.locator('strong').first().textContent();
  const others = [];
  for (const [name, avatar] of [['Lan', 'fox'], ['WWWWWWWWWWWWWWWW', 'tiger'], ['Tuấn', 'owl'], ['Chi', 'panda'], ['Bình', 'shark']].slice(0, seats - 1)) {
    const c = await wire(srv.url, name, avatar);
    await c.send('room:join', { code });
    c.auto = (me, t) => me.act(t.legal.canAllIn ? 'allin' : 'call');
    others.push(c);
  }
  await page.getByRole('button', { name: 'Start game' }).click();
  const eye = others[0], shove = page.getByRole('button', { name: /^All-in/ });
  let done = 0;
  while (!done) { // a split pot busts nobody, so keep going until someone is out
    await until('someone out, or my turn', async () => {
      if (eye.view?.winners && eye.view.seats.some((s) => s?.dealt && s.chips === 0)) return (done = 1);
      if (await shove.isEnabled().catch(() => false)) await shove.click({ timeout: 1000 }).catch(() => {});
      return false;
    }, 90_000);
  }
  const out = eye.view.seats.filter((s) => s?.dealt && s.chips === 0).map((s) => s.nickname), hand = eye.view.handNo;
  await page.getByText('Out of chips!').waitFor({ timeout: 15_000 });
  const began = Date.now(), text = await page.getByText(/to eat it/).textContent();
  console.log(text);
  if (!out.every((n) => text.includes(n))) { failed = true; console.log('FAIL missing name', out); }
  for (const at of [0.9, 1.5, 2.3, 3.2, 5.3]) {
    await sleep(Math.max(0, began + at * 1000 - Date.now()));
    await page.screenshot({ path: `${dir}/${seats}-${width}-${at}.png`, timeout: 60000 });
    console.log('shot', at, 'taken at', ((Date.now() - began) / 1000).toFixed(2));
  }
  await page.getByText('Out of chips!').waitFor({ state: 'detached', timeout: 15_000 });
  if (eye.view.handNo !== hand) { failed = true; console.log('FAIL the next hand started before the scene ended'); }
  await until('next hand', () => eye.view.handNo > hand);
  console.log('scene over, next hand started, stacks', eye.view.seats.filter(Boolean).map((s) => s.chips + s.bet).join(' '));
} catch (e) { failed = true; console.error(e); } finally { await browser.close(); srv.stop(); }
process.exit(failed ? 1 : 0);
