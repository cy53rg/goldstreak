import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // works at any address, including a GitHub Pages subfolder
  plugins: [preact()],
  define: { global: 'globalThis' },
  build: { chunkSizeWarningLimit: 1200 },
});
