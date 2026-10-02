import { ASR_DOWNLOAD_MB } from '../voice/ondevice/models.js';

/**
 * The microphone: a push-to-talk button, or — in hands-free mode — a status
 * line saying what the app is listening for. Shows what's being heard while
 * the player speaks, and explains in plain words when the mic can't be used.
 */
export function VoiceControls({ voice, handsFree, onHandsFreeChange, pending }) {
  if (!voice.supported) {
    return (
      <p className="muted mic-unsupported">
        Speech input isn’t available in this browser. You can still type your moves below.
      </p>
    );
  }

  return (
    <div className="mic">
      <label className="switch">
        <input type="checkbox" checked={handsFree} onChange={(e) => onHandsFreeChange(e.target.checked)} />
        <span>
          Hands-free — always listening; say <strong>“make move”</strong> or <strong>“hey chess”</strong> to begin
        </span>
      </label>

      {handsFree ? (
        <div className={`mic-status ${voice.awake || pending ? 'mic-status-active' : ''}`} role="status">
          <MicIcon />
          <span>{handsFreeStatus(voice, pending)}</span>
        </div>
      ) : (
        <button
          type="button"
          className={`mic-button ${voice.listening ? 'mic-listening' : ''}`}
          onClick={voice.toggle}
          aria-pressed={voice.listening}
        >
          <MicIcon />
          <span>{voice.listening ? 'Listening… (click to stop)' : 'Speak a move'}</span>
        </button>
      )}
      <p className="mic-hint">
        <kbd>Space</kbd> or <kbd>M</kbd> {handsFree ? 'to start listening' : 'to speak'} · <kbd>Esc</kbd> to cancel
      </p>

      {(voice.listening || handsFree) && (
        <p className="mic-interim" aria-hidden="true">
          {voice.interim ? `“${voice.interim}”` : ' '}
        </p>
      )}
      {voice.model && <ModelStatus model={voice.model} />}
      {voice.error && (
        <p className="feedback feedback-error" role="alert">
          {voice.error}
        </p>
      )}
    </div>
  );
}

/** The on-device model's download, as it happens the first time (then it's cached). */
function ModelStatus({ model }) {
  if (model.asr === 'ready') {
    return <p className="muted model-status">Voice Chess speech model ready — runs on this device.</p>;
  }
  if (model.asr === 'error') {
    return (
      <p className="feedback feedback-error model-status" role="alert">
        The speech model couldn’t be loaded ({model.error}). Switch Settings → Speech recognition to the browser’s.
      </p>
    );
  }
  if (model.asr !== 'loading') return null;
  const percent = Math.round(model.progress * 100);
  return (
    <div className="model-status">
      <p className="muted">Downloading the Voice Chess speech model (one time, about {ASR_DOWNLOAD_MB} MB)… {percent}%</p>
      <progress max="100" value={percent} aria-label="Speech model download" />
    </div>
  );
}

function handsFreeStatus(voice, pending) {
  if (pending?.kind === 'confirm') return pending.action ? 'Say “yes” or “no”.' : 'Say “yes” to play it, or “no”.';
  if (pending?.kind === 'choose') return 'Say which one you mean.';
  if (voice.awake) return 'Listening for your move or question…';
  return 'Say “make move”, then your move — or “hey chess”, then a question.';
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
