import { useCallback, useEffect, useRef, useState } from 'react';
import { playSound, setSoundsEnabled, soundForMove, unlockAudio } from './audio/sounds.js';
import { Board } from './components/Board.jsx';
import { GameControls } from './components/GameControls.jsx';
import { MoveHistory } from './components/MoveHistory.jsx';
import { MovePanel } from './components/MovePanel.jsx';
import { DIFFICULTY_LEVELS } from './engine/stockfishEngine.js';
import { describeGameStatus } from './game/gameStatus.js';
import { useChessGame } from './game/useChessGame.js';
import { useMoveCommands } from './game/useMoveCommands.js';
import { useSettings } from './game/useSettings.js';
import { useVoiceControl } from './game/useVoiceControl.js';

export default function App() {
  const [playerColor, setPlayerColor] = useState('w');
  const [difficultyId, setDifficultyId] = useState(2);
  const [settings, updateSettings] = useSettings();
  const difficulty = DIFFICULTY_LEVELS.find((level) => level.id === difficultyId);

  const { game, fen, history, isPlayerTurn, engineReady, engineThinking, engineError, playMove, newGame, undo } =
    useChessGame({ playerColor, difficulty });

  const commands = useMoveCommands({ game, fen, isPlayerTurn, playMove });
  const turnOffHandsFree = useCallback(() => updateSettings({ handsFree: false }), [updateSettings]);
  const voice = useVoiceControl({
    commands,
    handsFree: settings.handsFree,
    speakPrompts: settings.speakPrompts,
    onHandsFreeFailed: turnOffHandsFree,
  });

  useMoveSounds({ game, history, playerColor, enabled: settings.sounds });

  const status = describeGameStatus(game);
  const lastMove = history.at(-1);
  const { pending } = commands;
  const proposedMoves = pending?.kind === 'confirm' ? [pending.move] : (pending?.options ?? []);

  const changeColor = (color) => {
    setPlayerColor(color);
    newGame();
  };

  let engineNote = null;
  if (engineError) engineNote = 'The chess engine failed to load. Try reloading the page.';
  else if (!engineReady) engineNote = 'Loading engine…';
  else if (engineThinking) engineNote = 'Stockfish is thinking…';

  return (
    <div className="app">
      <header className="app-header">
        <h1>Voice Chess</h1>
        <p className="muted">Play Stockfish by dragging, clicking — or speaking your moves.</p>
      </header>

      <main className="layout">
        <div className="board-column">
          <div className={`status ${status.over ? 'status-over' : ''}`}>
            <span>{status.text}</span>
            {engineNote && <span className="muted">{engineNote}</span>}
          </div>
          <Board
            game={game}
            fen={fen}
            playerColor={playerColor}
            canMove={isPlayerTurn}
            lastMove={lastMove}
            onMove={playMove}
            proposedMoves={proposedMoves}
          />
        </div>

        <aside className="side-column">
          <MovePanel
            commands={commands}
            voice={voice}
            handsFree={settings.handsFree}
            onHandsFreeChange={(handsFree) => updateSettings({ handsFree })}
            disabled={status.over}
          />
          <GameControls
            difficultyId={difficultyId}
            onDifficultyChange={setDifficultyId}
            playerColor={playerColor}
            onPlayerColorChange={changeColor}
            onNewGame={newGame}
            onUndo={undo}
            canUndo={history.some((move) => move.color === playerColor)}
            settings={settings}
            onSettingsChange={updateSettings}
          />
          <MoveHistory history={history} />
        </aside>
      </main>
    </div>
  );
}

/** A knock for every new move, whoever made it; silence for takebacks and new games. */
function useMoveSounds({ game, history, playerColor, enabled }) {
  useEffect(() => setSoundsEnabled(enabled), [enabled]);

  // Browsers only allow audio once the page has been interacted with.
  useEffect(() => {
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const heard = useRef(history.length);
  useEffect(() => {
    const grew = history.length > heard.current;
    heard.current = history.length;
    const move = history.at(-1);
    if (!grew || !move) return;
    const sound = soundForMove(move, { inCheck: game.inCheck(), gameOver: game.isGameOver() });
    playSound(sound, { opponent: move.color !== playerColor });
  }, [history, game, playerColor]);
}
