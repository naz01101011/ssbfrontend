// Vite: dev server (`yarn start`) and production build (`yarn build`, into
// build/ - the folder Netlify publishes).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'build',
    // the Netlify functions/edge functions are built by Netlify, not here
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        // Hash-only file names: ad and cookie-banner blockers match words like
        // "cookie", "privacy" or "ads" in URLs, and a blocked page chunk would
        // leave that page empty for the reader.
        entryFileNames: 'assets/[hash].js',
        chunkFileNames: 'assets/[hash].js',
        assetFileNames: 'assets/[hash][extname]',
      },
    },
  },
  // `yarn start` (development) and `yarn preview` (the production build).
  // Port 3000: the origin Sanity's CORS settings allow locally. The archive
  // API runs separately: `yarn dev:api`.
  server: { port: 3000, strictPort: true, proxy: { '/api': 'http://localhost:8787' } },
  preview: { port: 3000, strictPort: true, proxy: { '/api': 'http://localhost:8787' } },
  // `yarn test`: the app's tests. (*.test.mjs / *.test.ts run with Node's own
  // test runner: `yarn test:edge`.)
  test: {
    include: ['src/**/*.test.{js,jsx}'],
    globals: true, // test() and expect() without imports, as under Jest
    environment: 'node', // the tested code needs no DOM
  },
});
