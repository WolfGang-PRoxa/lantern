import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement (npm run dev + npm run dev:server), Vite renvoie l'API vers le serveur Lantern.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:4317',
      '/media': 'http://localhost:4317',
      '/decor': 'http://localhost:4317',
    },
  },
});
