import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the built game works when hosted as an artifact.
  base: './',
  server: { port: 5173, strictPort: true },
  // Three.js alone is ~550 kB minified (140 kB gzipped), which is expected.
  build: { chunkSizeWarningLimit: 700 },
});
