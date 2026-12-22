import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('node_modules/date-fns') ||
            id.includes('node_modules/react-day-picker')
          ) {
            return 'vendor-dates';
          }
          if (
            id.includes('node_modules/flag-icons') ||
            id.includes('node_modules/i18n-iso-countries') ||
            id.includes('node_modules/libphonenumber-js')
          ) {
            return 'vendor-intl';
          }
          if (id.includes('node_modules/@dnd-kit')) {
            return 'vendor-dnd';
          }
        },
      },
    },
  },
});
