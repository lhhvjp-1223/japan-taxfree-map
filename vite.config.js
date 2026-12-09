import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 將 MapLibre 拆成獨立 chunk，長期快取
        manualChunks(id) {
          if (id.includes('maplibre-gl')) return 'maplibre';
          if (id.includes('node_modules')) return 'vendor';
        },
      },
    },
  },
  server: { port: 5173, open: false },
});
