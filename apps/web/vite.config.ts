import { defineConfig } from 'vite';

// GitHub Pages serves the site from /<repository>/ (also used by `vite preview`);
// the dev server serves it from /.
const PAGES_BASE = '/junxions-perso/';

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? PAGES_BASE : '/',
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Three.js alone is ~150 kB gzip (ADR 0001); the budget is 1.5 MB compressed (§10.5).
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      // Multi-page build: the game and the road-tool prototype (paths relative to the Vite root).
      input: {
        main: 'index.html',
        roadTool: 'proto/road-tool.html',
      },
    },
  },
}));
