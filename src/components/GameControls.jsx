import { DIFFICULTY_LEVELS } from '../engine/stockfishEngine.js';

export function GameControls({
  difficultyId,
  onDifficultyChange,
  playerColor,
  onPlayerColorChange,
  onNewGame,
  onUndo,
  canUndo,
  settings,
  onSettingsChange,
}) {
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
        {[
          ['w', 'White'],
          ['b', 'Black'],
        ].map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="player-color"
              value={value}
              checked={playerColor === value}
              onChange={() => onPlayerColorChange(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <fieldset className="field toggles">
        <legend>Sound</legend>
        <label>
          <input
            type="checkbox"
            checked={settings.sounds}
            onChange={(e) => onSettingsChange({ sounds: e.target.checked })}
          />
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
      <div className="button-row">
        <button type="button" onClick={onNewGame}>
          New game
        </button>
        <button type="button" onClick={onUndo} disabled={!canUndo}>
          Take back
        </button>
      </div>
    </section>
  );
}
