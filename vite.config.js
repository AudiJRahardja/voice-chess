import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The ML workspace holds a Python venv and tens of thousands of audio clips;
// Vite must neither watch nor scan it.
const ML_IGNORED = ['**/ml/.venv/**', '**/ml/data/**', '**/ml/runs/**', '**/ml/results/**'];

export default defineConfig({
  plugins: [react()],
  server: {
    watch: { ignored: ML_IGNORED },
  },
  optimizeDeps: {
    entries: ['index.html', 'tools/recorder/index.html'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.js', 'ml/**/*.test.js', 'tools/**/*.test.js'],
    exclude: ['**/node_modules/**', ...ML_IGNORED],
  },
});
