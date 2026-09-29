// Copies the Stockfish WASM engine out of node_modules into public/ so Vite
// serves it as a static asset. The engine must be loaded as a classic Web
// Worker from a URL (it locates its .wasm file relative to its own path), so
// it can't go through the normal import/bundling pipeline.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish', 'bin');
const dest = join(root, 'public', 'stockfish');
const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];

mkdirSync(dest, { recursive: true });
for (const file of files) copyFileSync(join(src, file), join(dest, file));
console.log(`Copied Stockfish engine to ${dest}`);
