import { DIFFICULTY_LEVELS } from '../engine/stockfishEngine.js';
import { ENGINES } from '../voice/recognizers.js';

/** The game itself: opponent strength, which side you play, new game and takeback. */
export function GameControls({ difficultyId, onDifficultyChange, playerColor, onPlayerColorChange, onNewGame, onUndo, canUndo }) {
  return (
    <section className="panel controls" aria-labelledby="controls-heading">
      <h2 id="controls-heading">Game</h2>
      <label className="field">
        <span>Difficulty</span>
        <select value={difficultyId} onChange={(e) => onDifficultyChange(Number(e.target.value))}>
          {DIFFICULTY_LEVELS.map((level) => (
            <option key={level.id} value={level.id}>
              {level.id}. {level.label}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="field color-choice">
        <legend>Play as</legend>
        <div className="segmented">
          {[
            ['w', 'White'],
            ['b', 'Black'],
          ].map(([value, label]) => (
            <label key={value} className={playerColor === value ? 'segment segment-on' : 'segment'}>
              <input
                type="radio"
                name="player-color"
                value={value}
                checked={playerColor === value}
                onChange={() => onPlayerColorChange(value)}
              />
              <span className={`player-swatch player-swatch-${value}`} aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="button-row">
        <button type="button" onClick={onNewGame}>
          New game
        </button>
        <button type="button" className="secondary" onClick={onUndo} disabled={!canUndo}>
          Take back
        </button>
      </div>
    </section>
  );
}

/** Speech recognition and sound, folded away until wanted. */
export function SettingsPanel({ settings, onSettingsChange }) {
  return (
    <details className="panel settings">
      <summary>
        <h2>Settings</h2>
      </summary>
      <label className="field">
        <span>Speech recognition</span>
        <select value={settings.speechEngine} onChange={(e) => onSettingsChange({ speechEngine: e.target.value })}>
          {Object.values(ENGINES).map((engine) => (
            <option key={engine.id} value={engine.id} disabled={!engine.supported()}>
              {engine.label}
              {engine.supported() ? '' : ' — not available in this browser'}
            </option>
          ))}
        </select>
        <span className="muted field-hint">
          {settings.speechEngine === 'on-device'
            ? 'Runs on this device: private and works offline once downloaded.'
            : 'In Chrome, audio is sent to Google for recognition.'}
        </span>
      </label>
      <fieldset className="field toggles">
        <legend>Sound</legend>
        <label>
          <input type="checkbox" checked={settings.sounds} onChange={(e) => onSettingsChange({ sounds: e.target.checked })} />
          Move sounds
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.speakPrompts}
            onChange={(e) => onSettingsChange({ speakPrompts: e.target.checked })}
          />
          Speak questions aloud
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.announceMoves}
            onChange={(e) => onSettingsChange({ announceMoves: e.target.checked })}
          />
          Read Stockfish’s moves aloud
        </label>
      </fieldset>
    </details>
  );
}
