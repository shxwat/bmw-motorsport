import { defineConfig } from 'vite';
import { resolve } from 'path';

// Two entry points now: the studio showcase and the driving mode. Vite only
// bundles index.html by default, so drive.html has to be declared or it works
// in dev and silently vanishes from the production build.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        drive: resolve(__dirname, 'drive.html'),
      },
    },
  },
});
