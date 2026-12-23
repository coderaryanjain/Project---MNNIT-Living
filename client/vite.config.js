import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Kept as an object: the short form rewrites the Host header, which the API compares with Origin.
const api = { target: 'http://127.0.0.1:3001' };

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': api,
      '/photos': api,
      '/socket.io': { ...api, ws: true },
    },
  },
});
