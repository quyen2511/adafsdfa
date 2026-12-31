import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { io } from 'socket.io-client';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Starts the built server on a free port with a throwaway database. */
export async function startServer(port) {
  const child = spawn('node', ['dist/index.js'], {
    cwd: join(root, 'server'), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(port), DATABASE_URL: '', SQLITE_PATH: join(mkdtempSync(join(tmpdir(), 'poker-')), 'test.db') },
  });
  await new Promise((ok, fail) => { child.stdout.once('data', ok); child.once('exit', () => fail(new Error('server did not start'))); });
  return { url: `http://localhost:${port}`, stop: () => child.kill() };
}
export const launch = (webgl = true) => chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), args: !webgl ? ['--disable-gpu', '--disable-3d-apis'] : process.env.GPU ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
/** Test client without a browser, for filling seats in automated checks only. */
export async function wire(url, nickname, avatar = 'bear') {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c = { s, view: null, auto: null, send: (e, p = {}) => s.emitWithAck(e, p) };
  s.on('room:update', ({ view }) => {
    c.view = view;
    if (c.auto && view.turn?.seat === view.mySeat) setTimeout(() => c.auto(c, view.turn), 350);
  });
  await c.send('hello', { nickname, avatar, takeover: false });
  c.act = (type, amount) => c.send('game:action', { turnId: c.view.turn.turnId, type, amount });
  return c;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, f, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`Timed out: ${what}`); await sleep(100); }
}
