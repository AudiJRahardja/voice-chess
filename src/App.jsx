import { useState } from 'react';
import { Board } from './components/Board.jsx';
import { GameControls } from './components/GameControls.jsx';
import { MoveHistory } from './components/MoveHistory.jsx';
import { TranscriptInput } from './components/TranscriptInput.jsx';
import { DIFFICULTY_LEVELS } from './engine/stockfishEngine.js';
import { describeGameStatus } from './game/gameStatus.js';
import { useChessGame } from './game/useChessGame.js';
import { useMoveCommands } from './game/useMoveCommands.js';
import { useSpeechInput } from './game/useSpeechInput.js';

export default function App() {
  const [playerColor, setPlayerColor] = useState('w');
  const [difficultyId, setDifficultyId] = useState(2);
  const difficulty = DIFFICULTY_LEVELS.find((level) => level.id === difficultyId);

  const { game, fen, history, isPlayerTurn, engineReady, engineThinking, engineError, playMove, newGame, undo } =
    useChessGame({ playerColor, difficulty });

  const commands = useMoveCommands({ game, fen, isPlayerTurn, playMove });
  const speech = useSpeechInput({ onResult: commands.submit });

  const status = describeGameStatus(game);
  const lastMove = history.at(-1);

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
          />
        </div>

        <aside className="side-column">
          <TranscriptInput
            onSubmit={commands.submit}
            onChoose={commands.choose}
            feedback={commands.feedback}
            options={commands.options}
            disabled={status.over}
            speech={speech}
          />
          <GameControls
            difficultyId={difficultyId}
            onDifficultyChange={setDifficultyId}
            playerColor={playerColor}
            onPlayerColorChange={changeColor}
            onNewGame={newGame}
            onUndo={undo}
            canUndo={history.some((move) => move.color === playerColor)}
          />
          <MoveHistory history={history} />
        </aside>
      </main>
    </div>
  );
}
