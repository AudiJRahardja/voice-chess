import { useState } from 'react';
import { describeMove } from '../voice/describeMove.js';
import { MicButton } from './MicButton.jsx';

/**
 * Where the player says or types a move. Typed text goes through exactly the
 * same parser → matcher pipeline as a spoken transcript.
 */
export function TranscriptInput({ onSubmit, onChoose, feedback, options, disabled, speech }) {
  const [text, setText] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit(text);
    setText('');
  };

  return (
    <section className="panel transcript" aria-labelledby="transcript-heading">
      <h2 id="transcript-heading">Your move</h2>
      <MicButton speech={speech} disabled={disabled} />
      <form onSubmit={handleSubmit} className="transcript-form">
        <label htmlFor="transcript-input" className="visually-hidden">
          Move, as you would say it
        </label>
        <input
          id="transcript-input"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. knight f3, e2 to e4, castle"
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
        {options.length > 0 && (
          <div className="button-row options">
            {options.map((move) => (
              <button key={move.lan} type="button" className="secondary" onClick={() => onChoose(move)}>
                {describeMove(move)}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
