import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    watch: {
      // Wait for atomic/truncated writes (e.g. Prettier on Windows) to finish
      // before Vite transforms changed modules, avoiding 0-byte cached transforms.
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 30,
      },
    },
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: {
      /** @design-system → design-system public components barrel */
      '@design-system': path.resolve(__dirname, 'src/design-system/components/index.ts'),
    },
  },
});
