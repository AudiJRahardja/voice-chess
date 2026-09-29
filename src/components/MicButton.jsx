/**
 * Press to say one move. Shows what the recogniser is hearing while you speak,
 * and explains in plain words when the microphone can't be used.
 */
export function MicButton({ speech, disabled }) {
  if (!speech.supported) {
    return (
      <p className="muted mic-unsupported">
        Speech input isn’t available in this browser — use Chrome or Edge to speak your moves. You can still type them
        below.
      </p>
    );
  }

  return (
    <div className="mic">
      <button
        type="button"
        className={`mic-button ${speech.listening ? 'mic-listening' : ''}`}
        onClick={speech.toggle}
        disabled={disabled && !speech.listening}
        aria-pressed={speech.listening}
      >
        <MicIcon />
        <span>{speech.listening ? 'Listening… (click to stop)' : 'Speak a move'}</span>
      </button>
      {speech.listening && (
        <p className="mic-interim" aria-hidden="true">
          {speech.interim ? `“${speech.interim}”` : 'Say a move, e.g. “knight f3”'}
        </p>
      )}
      {speech.error && (
        <p className="feedback feedback-error" role="alert">
          {speech.error}
        </p>
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"
      />
    </svg>
  );
}
