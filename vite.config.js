import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The ML workspace holds a Python venv and tens of thousands of audio clips;
// Vite must neither watch nor scan it.
const ML_IGNORED = ['**/ml/.venv/**', '**/ml/.venv-export/**', '**/ml/data/**', '**/ml/runs/**', '**/ml/results/**'];

// Cross-origin isolation lets the on-device speech model use several threads
// (SharedArrayBuffer). Everything the app loads is same-origin, so it's safe.
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  server: {
    watch: { ignored: ML_IGNORED },
    headers: ISOLATION,
  },
  preview: { headers: ISOLATION },
  worker: { format: 'es' },
  optimizeDeps: {
    entries: ['index.html', 'tools/recorder/index.html'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.js', 'ml/**/*.test.js', 'tools/**/*.test.js'],
    exclude: ['**/node_modules/**', ...ML_IGNORED],
  },
});
