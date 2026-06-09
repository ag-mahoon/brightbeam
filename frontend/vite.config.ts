import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { ClientRequest } from 'http';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        configure: (proxy) => {
          // http-proxy forwards the browser's Content-Length AND adds
          // Transfer-Encoding: chunked — Node.js rejects requests with both.
          // Strip Transfer-Encoding when Content-Length is already present.
          proxy.on('proxyReq', (proxyReq: ClientRequest) => {
            if (proxyReq.getHeader('content-length')) {
              proxyReq.removeHeader('transfer-encoding');
            }
          });
        },
      },
      '/health': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
