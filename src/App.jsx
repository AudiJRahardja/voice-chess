import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSound, setSoundsEnabled, soundForMove, unlockAudio } from './audio/sounds.js';
import { Board } from './components/Board.jsx';
import { GameControls, SettingsPanel } from './components/GameControls.jsx';
import { MoveHistory } from './components/MoveHistory.jsx';
import { MovePanel } from './components/MovePanel.jsx';
import { PlayerBar } from './components/PlayerBar.jsx';
import { DIFFICULTY_LEVELS } from './engine/stockfishEngine.js';
import { describeGameStatus } from './game/gameStatus.js';
import { capturedPieces, materialPoints } from './game/material.js';
import { useChessGame } from './game/useChessGame.js';
import { useKeyboardShortcuts } from './game/useKeyboardShortcuts.js';
import { useMoveCommands } from './game/useMoveCommands.js';
import { useSettings } from './game/useSettings.js';
import { useVoiceControl } from './game/useVoiceControl.js';
import { announceMove } from './voice/prompts.js';
import { describeBoard } from './voice/queries.js';

const MOVE_INPUT_ID = 'transcript-input';

export default function App() {
  const [playerColor, setPlayerColor] = useState('w');
  const [difficultyId, setDifficultyId] = useState(2);
  const [settings, updateSettings] = useSettings();
  const difficulty = DIFFICULTY_LEVELS.find((level) => level.id === difficultyId);

  const { game, fen, history, isPlayerTurn, engineReady, engineThinking, engineError, playMove, newGame, undo } =
    useChessGame({ playerColor, difficulty });

  const actions = useMemo(() => ({ undo, 'new-game': newGame }), [undo, newGame]);
  const commands = useMoveCommands({ game, fen, isPlayerTurn, playerColor, playMove, actions });
  const turnOffHandsFree = useCallback(() => updateSettings({ handsFree: false }), [updateSettings]);
  const voice = useVoiceControl({
    commands,
    handsFree: settings.handsFree,
    speakPrompts: settings.speakPrompts,
    announceMoves: settings.announceMoves,
    onHandsFreeFailed: turnOffHandsFree,
    engine: settings.speechEngine,
  });
  useKeyboardShortcuts({ voice, commands, inputId: MOVE_INPUT_ID });

  const announcement = useMoveFeedback({ game, history, playerColor, sounds: settings.sounds, announce: voice.announce });

  const status = describeGameStatus(game);
  const lastMove = history.at(-1);
  const { pending } = commands;
  // Arrows for a move awaiting yes/no, or the options of a "which one?" (a "take back?" has none).
  const proposedMoves = pending?.move ? [pending.move] : (pending?.options ?? []);

  const changeColor = (color) => {
    setPlayerColor(color);
    newGame();
  };

  const engineColor = playerColor === 'w' ? 'b' : 'w';
  const captured = capturedPieces(history);
  const points = materialPoints(game);
  const lead = points[playerColor] - points[engineColor];
  let engineNote = null;
  if (engineError) engineNote = 'Engine failed to load — try reloading the page.';
  else if (!engineReady) engineNote = 'Loading engine…';
  else if (engineThinking) engineNote = 'Thinking…';

  return (
    <div className="app">
      <header className="app-header">
        <h1>Voice Chess</h1>
        <p className="muted">Play Stockfish by speaking, typing, clicking, dragging or using the arrow keys.</p>
      </header>

      <main className="layout">
        <aside className="left-column" aria-label="Game and settings">
          <GameControls
            difficultyId={difficultyId}
            onDifficultyChange={setDifficultyId}
            playerColor={playerColor}
            onPlayerColorChange={changeColor}
            onNewGame={newGame}
            onUndo={undo}
            canUndo={history.some((move) => move.color === playerColor)}
          />
          <SettingsPanel settings={settings} onSettingsChange={updateSettings} />
        </aside>

        <div className="board-column">
          <PlayerBar
            name="Stockfish"
            detail={difficulty.label}
            color={engineColor}
            captured={captured[engineColor]}
            advantage={-lead}
            active={!status.over && game.turn() === engineColor}
            note={engineNote}
          />
          <h2 className="visually-hidden">Board</h2>
          <p id="board-description" className="visually-hidden">
            {describeBoard(game, playerColor)}
          </p>
          <Board
            game={game}
            fen={fen}
            playerColor={playerColor}
            canMove={isPlayerTurn}
            lastMove={lastMove}
            onMove={playMove}
            proposedMoves={proposedMoves}
          />
          <PlayerBar
            name="You"
            color={playerColor}
            captured={captured[playerColor]}
            advantage={lead}
            active={!status.over && game.turn() === playerColor}
            note={!status.over && game.turn() === playerColor ? 'Your move' : null}
          />
          {/* Whose turn it is shows on the player bars; this line is for check and the result. */}
          {(status.over || game.inCheck()) && (
            <div className={`status ${status.over ? 'status-over' : 'status-check'}`}>
              <span>{status.text}</span>
              {status.over && (
                <button type="button" onClick={newGame}>
                  Play again
                </button>
              )}
            </div>
          )}
          <p className="visually-hidden" role="status" aria-live="polite">
            {announcement}
          </p>
        </div>

        <aside className="side-column" aria-label="Your move">
          <MovePanel
            commands={commands}
            voice={voice}
            handsFree={settings.handsFree}
            onHandsFreeChange={(handsFree) => updateSettings({ handsFree })}
            gameOver={status.over}
            inputId={MOVE_INPUT_ID}
          />
          <MoveHistory history={history} />
        </aside>
      </main>
    </div>
  );
}

/**
 * After every new move (not takebacks or new games): a knock, and — for
 * Stockfish's moves and the end of the game — an announcement, read aloud if
 * enabled and returned for the screen-reader live region.
 */
function useMoveFeedback({ game, history, playerColor, sounds, announce }) {
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => setSoundsEnabled(sounds), [sounds]);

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
    const text = announceMove(move, game, playerColor);
    if (text) {
      setAnnouncement(text);
      announce(text);
    }
  }, [history, game, playerColor, announce]);

  return announcement;
}
