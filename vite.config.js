import { defineConfig } from 'vite';

// User site (https://mimish0778.github.io/) is served from the root.
export default defineConfig({
  base: '/',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900, // three.js alone is ~800 kB (~250 kB gzipped)
    rolldownOptions: {
      output: {
        // three.js in its own file: it rarely changes, so browsers can keep it cached across site updates
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\/]three/ }] },
      },
    },
  },
});
