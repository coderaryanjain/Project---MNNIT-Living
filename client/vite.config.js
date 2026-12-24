import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { squeeze } from '../scripts/squeeze.js';

// Kept as an object: the short form rewrites the Host header, which the API compares with Origin.
const api = { target: 'http://127.0.0.1:3001' };

// The headline is the first thing on the page, so its fonts are fetched straight away.
const preloadFonts = {
  name: 'preload-fonts',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { bundle = {} }) =>
      Object.keys(bundle)
        .filter((file) => /(anek-basic|anek-rupee|stencil-basic).*woff2$/.test(file))
        .map((file) => ({
          tag: 'link',
          attrs: {
            rel: 'preload',
            as: 'font',
            type: 'font/woff2',
            crossorigin: '',
            href: `/${file}`,
          },
          injectTo: 'head',
        })),
  },
};

const compress = {
  name: 'compress',
  apply: 'build',
  writeBundle: ({ dir }) => squeeze(dir),
};

export default defineConfig({
  plugins: [react(), preloadFonts, compress],
  // Fonts written into the CSS as data would be blocked by the content policy.
  build: { assetsInlineLimit: 0 },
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
