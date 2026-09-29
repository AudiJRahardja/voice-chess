/**
 * Thin promise-based wrapper around the Stockfish WASM engine running in a
 * Web Worker. Speaks just enough UCI to ask for a best move.
 *
 * Requests are serialised: each getBestMove() waits for the previous search to
 * finish, so a "bestmove" line can always be attributed to the right request.
 * Callers that no longer care about a result (new game, takeback) call stop()
 * and discard the answer themselves.
 */

export const ENGINE_URL = '/stockfish/stockfish-19-lite-single.js';

/**
 * Difficulty presets. Stockfish's "Skill Level" (0-20) makes it deliberately
 * pick weaker moves; limiting depth and think time keeps low levels fast and
 * genuinely beatable.
 */
export const DIFFICULTY_LEVELS = [
  { id: 1, label: 'Beginner', skillLevel: 0, depth: 1, moveTime: 100 },
  { id: 2, label: 'Casual', skillLevel: 3, depth: 3, moveTime: 200 },
  { id: 3, label: 'Club', skillLevel: 8, depth: 6, moveTime: 400 },
  { id: 4, label: 'Strong', skillLevel: 13, depth: 10, moveTime: 800 },
  { id: 5, label: 'Expert', skillLevel: 17, depth: 14, moveTime: 1200 },
  { id: 6, label: 'Maximum', skillLevel: 20, depth: 18, moveTime: 2000 },
];

export class StockfishEngine {
  #worker;
  #listeners = new Set();
  #queue = Promise.resolve();
  #ready;

  constructor(url = ENGINE_URL) {
    this.#worker = new Worker(url);
    this.#worker.onmessage = (event) => {
      const line = String(event.data);
      for (const listener of [...this.#listeners]) listener(line);
    };
    this.#ready = this.#handshake();
  }

  /** Resolves with a UCI move string such as "e2e4" or "e7e8q", or null if there is none. */
  getBestMove(fen, { skillLevel, depth, moveTime }) {
    const job = this.#queue.then(async () => {
      await this.#ready;
      this.#send(`setoption name Skill Level value ${skillLevel}`);
      this.#send(`position fen ${fen}`);
      const done = this.#waitFor((line) => line.startsWith('bestmove'));
      this.#send(`go depth ${depth} movetime ${moveTime}`);
      const move = (await done).split(' ')[1];
      return move && move !== '(none)' ? move : null;
    });
    this.#queue = job.catch(() => {});
    return job;
  }

  /** Ends the current search early; its bestmove still resolves the pending request. */
  stop() {
    this.#send('stop');
  }

  newGame() {
    this.#send('ucinewgame');
  }

  terminate() {
    this.#worker.terminate();
    this.#listeners.clear();
  }

  async #handshake() {
    const uciOk = this.#waitFor((line) => line === 'uciok');
    this.#send('uci');
    await uciOk;
    const readyOk = this.#waitFor((line) => line === 'readyok');
    this.#send('isready');
    await readyOk;
  }

  #send(command) {
    this.#worker.postMessage(command);
  }

  #waitFor(predicate) {
    return new Promise((resolve) => {
      const listener = (line) => {
        if (!predicate(line)) return;
        this.#listeners.delete(listener);
        resolve(line);
      };
      this.#listeners.add(listener);
    });
  }
}
