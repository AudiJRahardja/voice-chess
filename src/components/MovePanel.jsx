import { useState } from 'react';
import { describeMove } from '../voice/describeMove.js';
import { VoiceControls } from './VoiceControls.jsx';

/**
 * Where the player says or types a move, and answers the app's questions.
 * Typed text goes through exactly the same conversation rules as speech —
 * including "yes" and "no".
 */
export function MovePanel({ commands, voice, handsFree, onHandsFreeChange, disabled }) {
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
        disabled={disabled}
      />

      <form onSubmit={handleSubmit} className="transcript-form">
        <label htmlFor="transcript-input" className="visually-hidden">
          Move, as you would say it
        </label>
        <input
          id="transcript-input"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={pending?.kind === 'confirm' ? 'yes or no' : 'e.g. knight f3, e2 to e4, castle'}
          autoComplete="off"
          spellCheck="false"
          disabled={disabled}
        />
        <button type="submit" disabled={disabled || !text.trim()}>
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
    </section>
  );
}
