/**
 * Where the on-device models are served from.
 *
 * By default, the app's own server: `public/models/` (exported by
 * `ml/voicechess/export_web.py`, git-ignored because it's ~100 MB). For a
 * deployment, VITE_MODEL_REPO names the Hugging Face model repo holding the
 * same files (set in .env.production, so production builds use the published
 * model: https://huggingface.co/AudiJRahardja/voice-chess-whisper-base).
 * Either way the browser caches them after the first download.
 */
const repo = import.meta.env?.VITE_MODEL_REPO;
const base = `${import.meta.env?.BASE_URL ?? '/'}models/`;

export const REMOTE_MODELS = Boolean(repo);
export const MODEL_BASE = base;
export const ASR_MODEL = repo || 'voice-chess-whisper';
export const WAKE_MODEL_URL =
  import.meta.env?.VITE_WAKE_MODEL_URL ||
  (repo ? `https://huggingface.co/${repo}/resolve/main/wakeword/wakeword.onnx` : `${base}wakeword/wakeword.onnx`);
/** Rough download size, shown before the first load. */
export const ASR_DOWNLOAD_MB = 98;
