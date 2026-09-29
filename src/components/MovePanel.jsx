import { useState } from 'react';
import { SHORTCUTS } from '../game/useKeyboardShortcuts.js';
import { describeMove } from '../voice/describeMove.js';
import { VoiceControls } from './VoiceControls.jsx';

/**
 * Where the player says or types a move or a question, and answers the
 * app's questions. Typed text goes through exactly the same conversation
 * rules as speech — including "yes", "no" and "where is my queen?". Stays
 * usable after the game ends, for questions and "new game".
 */
export function MovePanel({ commands, voice, handsFree, onHandsFreeChange, gameOver, inputId }) {
  const [text, setText] = useState('');
  const { pending, feedback } = commands;

  const handleSubmit = (event) => {
    event.preventDefault();
    commands.handle(text, { source: 'typed' });
    setText('');
  };

  const answer = (action) => () => {
    voice.interrupt();
    action();
  };

  return (
    <section className="panel transcript" aria-labelledby="move-heading">
      <h2 id="move-heading">Your move</h2>
      <VoiceControls
        voice={voice}
        handsFree={handsFree}
        onHandsFreeChange={onHandsFreeChange}
        pending={pending}
      />

      <form onSubmit={handleSubmit} className="transcript-form">
        <label htmlFor={inputId} className="visually-hidden">
          Move or question, as you would say it
        </label>
        <input
          id={inputId}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder(pending, gameOver)}
          autoComplete="off"
          spellCheck="false"
        />
        <button type="submit" disabled={!text.trim()}>
          Go
        </button>
      </form>

      <div className="feedback-region" aria-live="polite">
        {feedback && <p className={`feedback feedback-${feedback.kind}`}>{feedback.text}</p>}
        {pending?.kind === 'confirm' && (
          <div className="button-row options">
            <button type="button" onClick={answer(commands.confirm)}>
              Yes, play it
            </button>
            <button type="button" className="secondary" onClick={answer(commands.reject)}>
              No
            </button>
          </div>
        )}
        {pending?.kind === 'choose' && (
          <div className="button-row options">
            {pending.options.map((move) => (
              <button key={move.lan} type="button" className="secondary" onClick={answer(() => commands.choose(move))}>
                {describeMove(move)}
              </button>
            ))}
            <button type="button" className="secondary" onClick={answer(commands.reject)}>
              Cancel
            </button>
          </div>
        )}
      </div>

      <details className="shortcuts">
        <summary>Keyboard shortcuts &amp; things to ask</summary>
        <dl>
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys}>
              <dt>
                <kbd>{keys}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
        <p className="muted">
          Ask (or type): “where is my queen?”, “what’s on e4?”, “where can my knight go?”, “what did you play?”,
          “whose turn is it?”, “material”, “describe the board”, “help”. Say “take back” or “new game” to control the
          game.
        </p>
      </details>
    </section>
  );
}

function placeholder(pending, gameOver) {
  if (pending?.kind === 'confirm') return 'yes or no';
  if (gameOver) return 'Game over — try “new game”';
  return 'Move or question, e.g. knight f3';
}
