import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: { main: 'index.html', studio: 'studio.html' },
      output: {
        // The compatibility package includes the full Rapier WASM binary. Keep
        // vendor cache keys stable across changes to handling, scenery and UI.
        manualChunks(id) {
          if (id.includes('/node_modules/@dimforge/rapier3d-compat/')) return 'rapier';
          if (id.includes('/node_modules/three/build/')) return 'three';
          if (id.includes('/node_modules/postprocessing/')) return 'postprocessing';
        },
      },
    },
  },
});
