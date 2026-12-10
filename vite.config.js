import { defineConfig } from 'vite';

// base './' lets the built site run from any sub-path (GitHub Pages: /<repo>/).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  esbuild: { target: 'es2022' },
});
