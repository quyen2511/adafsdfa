// Screenshots of panels, reactions and an all-in: node e2e/look2.mjs
import { mkdirSync } from 'node:fs';
import { launch, sleep, startServer, until, wire } from './lib.mjs';
const dir = 'e2e/shots/panels'; mkdirSync(dir, { recursive: true });
const srv = await startServer(4950 + Math.floor(Math.random() * 40)), browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 640 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.addInitScript(() => localStorage.setItem('poker.settings', JSON.stringify({ quality: 'low' })));
  const shot = (n) => page.screenshot({ path: `${dir}/${n}.png`, timeout: 60000 });
  await page.goto(srv.url);
  await page.getByRole('button', { name: 'Create room' }).click();
  console.log('empty nickname →', await page.getByRole('alert').textContent());
  await page.getByRole('button', { name: 'Poker rules' }).click(); await sleep(300); await shot('rules');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Settings' }).click(); await sleep(300); await shot('settings');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Nickname').fill('Minh');
  await page.getByRole('button', { name: 'Change avatar' }).click(); await page.getByRole('button', { name: 'lion' }).click();
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = await page.locator('strong').first().textContent();
  const a = await wire(srv.url, 'Lan', 'fox'), b = await wire(srv.url, 'Tuan', 'tiger');
  for (const c of [a, b]) { await c.send('room:join', { code }); c.auto = (me, t) => me.act(t.legal.canCheck ? 'check' : 'call'); }
  await page.getByRole('button', { name: 'Start game' }).click();
  await a.send('chat:send', { text: 'Chúc may mắn!' });
  await page.getByRole('button', { name: 'Show chat' }).click().catch(() => {});
  await page.getByLabel('Message', { exact: true }).fill('Thanks, good luck all');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const allin = page.getByRole('button', { name: /^All-in/ });
  await until('my turn', () => allin.isEnabled(), 40000);
  void a.send('chat:react', { kind: 'sticker', id: 'bluff' }); void b.send('chat:react', { kind: 'emoji', id: '🔥' });
  await allin.click();
  await page.getByText('All-in', { exact: true }).nth(1).waitFor(); await sleep(400); await shot('allin');
} finally { await browser.close(); srv.stop(); }
process.exit(0);
