import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('node_modules/@react-three/')) return 'r3f';
          if (id.includes('node_modules/react') || id.includes('node_modules/zustand')) return 'vendor';
        },
      },
    },
  },
  server: {
    // In dev the API server (server/index.ts, port 3000) runs next to Vite; in production it also
    // serves the app. 127.0.0.1, not localhost: another app may hold [::1] on the same port.
    proxy: {
      '/api': { target: `http://127.0.0.1:${process.env.PORT ?? 3000}`, changeOrigin: true },
    },
  },
});
