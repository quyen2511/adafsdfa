// Takes screenshots of the main screens: node e2e/look.mjs [width] [height] [quality]
import { mkdirSync } from 'node:fs';
import { launch, sleep, startServer, until, wire } from './lib.mjs';
const [w = 1280, h = 720, q = 'high'] = process.argv.slice(2);
const port = 4100 + Math.floor(Math.random() * 800), dir = `e2e/shots/${w}x${h}`;
mkdirSync(dir, { recursive: true });
const srv = await startServer(port), browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('[page]', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.addInitScript((q) => localStorage.setItem('poker.settings', JSON.stringify({ quality: q })), q);
  const shot = (n) => page.screenshot({ path: `${dir}/${n}.png`, timeout: 60000 });
  await page.goto(srv.url);
  await page.getByLabel('Nickname').fill('Minh');
  await shot('1-lobby');
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = await page.locator('strong').first().textContent();
  const names = q === 'zoom' ? [] : [['Lan', 'fox'], ['Tuan', 'tiger'], ['Mai', 'panda'], ['Huy', 'shark'], ['Vy', 'unicorn']];
  const cs = [];
  for (const [n, a] of names) { const c = await wire(srv.url, n, a); await c.send('room:join', { code }); cs.push(c); }
  await sleep(6000); await shot('2-waiting');
  await page.getByRole('button', { name: 'Start game' }).click();
  const all = () => cs[0].view;
  let mode = 'call';
  for (const c of cs) c.auto = async (me, t) => {
    const l = t.legal;
    if (mode === 'allin' && l.canAllIn) return me.act('allin');
    if (mode === 'raise' && l.minRaiseTo && Math.random() < 0.6) return me.act('raise', Math.min(l.maxRaiseTo, l.minRaiseTo * 2 + 15));
    return me.act(l.canCheck ? 'check' : 'call');
  };
  const mine = async () => { const n = await page.getByRole('button', { name: /^(Check|Call)/ }).all(); for (const b of n) if (await b.isEnabled()) return b; };
  mode = 'raise';
  let b = await until('my turn', mine, 60000);
  await sleep(1500); await shot('3-preflop');
  await b.click();
  await until('flop', () => all().phase === 'flop', 60000);
  b = await until('my turn', mine, 60000); await sleep(2500); await shot('4-flop');
  mode = 'allin';
  const allin = page.getByRole('button', { name: /^All-in/ });
  if (await allin.isEnabled()) await allin.click(); else await b.click();
  await sleep(900); await shot('5-allin');
  await page.getByText(/ wins?$| split the pot$/).first().waitFor({ timeout: 90000 });
  await sleep(1200); await shot('6-win');
} finally { await browser.close(); srv.stop(); }
process.exit(0);
