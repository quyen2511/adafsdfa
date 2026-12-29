import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 3001}`;
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['three', 'react', 'react-dom'] },
  server: { host: true, port: 5173, proxy: { '/socket.io': { target: server, ws: true } } },
  build: { chunkSizeWarningLimit: 1800 },
});
