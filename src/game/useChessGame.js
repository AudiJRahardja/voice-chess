import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { StockfishEngine } from '../engine/stockfishEngine.js';

/** The engine never replies sooner than this after the player's move, so both moves are seen to happen. */
const MIN_REPLY_MS = 600;

/**
 * Owns the chess.js game, the Stockfish opponent and the turn loop.
 * UI components read the returned state and call the returned actions; they
 * never touch chess.js or the engine directly.
 *
 * @param {{ playerColor: 'w' | 'b', difficulty: { skillLevel: number, depth: number, moveTime: number } }} options
 */
export function useChessGame({ playerColor, difficulty }) {
  const gameRef = useRef(new Chess());
  const [engine, setEngine] = useState(null);
  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [history, setHistory] = useState([]);
  const [gameId, setGameId] = useState(0);
  const [engineThinking, setEngineThinking] = useState(false);
  const [engineError, setEngineError] = useState(null);

  // Read difficulty through a ref so changing it mid-search doesn't restart the search.
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;

  const sync = useCallback(() => {
    const game = gameRef.current;
    setFen(game.fen());
    setHistory(game.history({ verbose: true }));
  }, []);

  useEffect(() => {
    let instance;
    try {
      instance = new StockfishEngine();
      setEngine(instance);
    } catch (error) {
      setEngineError(error);
    }
    return () => instance?.terminate();
  }, []);

  // Engine's turn: ask Stockfish for a move whenever the position changes.
  useEffect(() => {
    const game = gameRef.current;
    if (!engine || game.isGameOver() || game.turn() === playerColor) return;

    let cancelled = false;
    let replyTimer;
    const started = performance.now();
    setEngineThinking(true);
    engine
      .getBestMove(game.fen(), difficultyRef.current)
      .then((uci) => {
        if (cancelled) return;
        if (!uci) return setEngineThinking(false);
        // An instant reply lands while the player's piece is still sliding and the board
        // appears to jump; pausing briefly lets each move animate and be heard on its own.
        const wait = Math.max(0, MIN_REPLY_MS - (performance.now() - started));
        replyTimer = setTimeout(() => {
          if (cancelled) return;
          game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
          sync();
          setEngineThinking(false);
        }, wait);
      })
      .catch((error) => {
        if (cancelled) return;
        setEngineError(error);
        setEngineThinking(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(replyTimer);
      engine.stop();
      setEngineThinking(false);
    };
  }, [engine, fen, gameId, playerColor, sync]);

  const isPlayerTurn = gameRef.current.turn() === playerColor && !gameRef.current.isGameOver();

  /**
   * Plays a move for the human player. Accepts anything chess.js accepts
   * (SAN string or { from, to, promotion }). Returns the verbose move, or null
   * if it is illegal or not the player's turn.
   */
  const playMove = useCallback(
    (move) => {
      const game = gameRef.current;
      if (game.turn() !== playerColor || game.isGameOver()) return null;
      try {
        const result = game.move(move);
        sync();
        return result;
      } catch {
        return null;
      }
    },
    [playerColor, sync],
  );

  const newGame = useCallback(() => {
    gameRef.current.reset();
    engine?.newGame();
    setGameId((id) => id + 1);
    sync();
  }, [engine, sync]);

  /** Takes back the player's last move (and the engine's reply, if it has made one). */
  const undo = useCallback(() => {
    const game = gameRef.current;
    if (game.turn() === playerColor) game.undo(); // the engine's reply
    game.undo(); // the player's move
    // Undoing past the start leaves the engine to move, so bump gameId to retrigger it.
    setGameId((id) => id + 1);
    sync();
  }, [playerColor, sync]);

  return {
    game: gameRef.current,
    fen,
    history,
    isPlayerTurn,
    engineReady: Boolean(engine),
    engineThinking,
    engineError,
    playMove,
    newGame,
    undo,
  };
}
