import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api/fabrics/generate': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/api/shirts': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/api/vests': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/api/pants': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
});
