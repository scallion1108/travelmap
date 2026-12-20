import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { AmapClient } from '../api/src/amap';
import { createApiHandler } from '../api/src/handler';
import { readServerEnv } from '../api/src/config';
// This plugin executes only in the Vite Node process, never in the browser bundle.
const api=createApiHandler(new AmapClient(()=>readServerEnv().key));
export default defineConfig({
  // Discover the worker-only decoder before the first QR import to prevent a dev reload.
  optimizeDeps: {include:['jsqr']},
  plugins: [react(), tailwindcss(),{name:'travelmap-api',configureServer(server){server.middlewares.use(api);},configurePreviewServer(server){server.middlewares.use(api);}}], envDir: '../..', server: { port: 5173, strictPort: true }, build: { rollupOptions: { output: { manualChunks: { maplibre: ['maplibre-gl'] } } } } });
