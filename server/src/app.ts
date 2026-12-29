import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import compression from 'compression';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServer, ServerToClient } from '@poker/shared';
import type { Store } from './db/store';
import { Gateway } from './gateway';
import type { Timing } from './room';

export interface AppOptions { store: Store; clientDir: string | null; corsOrigins: string[]; trustProxy: boolean; timing?: Timing }

export function createApp(o: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  const http = createServer(app);
  const io = new Server<ClientToServer, ServerToClient>(http, {
    maxHttpBufferSize: 10_000,
    // Closed tabs are noticed at once. This is for dead networks, and leaves room for a browser that stalls while loading.
    pingInterval: 8000, pingTimeout: 15_000,
    ...(o.corsOrigins.length ? { cors: { origin: o.corsOrigins } } : {}),
  });
  const gateway = new Gateway(io, o.store, o);

  app.get('/health', (_req, res) => { res.json({ ok: true, rooms: gateway.rooms.size }); });
  if (o.clientDir && existsSync(join(o.clientDir, 'index.html'))) {
    const dir = o.clientDir;
    app.use('/assets', express.static(join(dir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dir));
    app.get('/{*path}', (_req, res) => { res.sendFile(join(dir, 'index.html')); });
  }
  return { http, io, gateway };
}
