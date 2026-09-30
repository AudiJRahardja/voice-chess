import { PIECE_NAMES } from '../voice/describeMove.js';

const GLYPHS = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

/**
 * One side of the board: who's playing, whose turn it is, what they've
 * captured and how far ahead on material they are.
 */
export function PlayerBar({ name, detail, color, captured, advantage, active, note }) {
  const opponent = color === 'w' ? 'b' : 'w';
  return (
    <div className={`player-bar ${active ? 'player-active' : ''}`}>
      <span className={`player-swatch player-swatch-${color}`} aria-hidden="true" />
      <span className="player-name">
        {name}
        {detail && <span className="muted"> · {detail}</span>}
      </span>
      {note && <span className="player-note">{note}</span>}
      <span className="player-captured">
        {captured.length > 0 && (
          <span className="visually-hidden">Captured: {captured.map((p) => PIECE_NAMES[p]).join(', ')}.</span>
        )}
        <span aria-hidden="true">{captured.map((p) => GLYPHS[opponent][p]).join('')}</span>
        {advantage > 0 && <span className="player-advantage"> +{advantage}</span>}
      </span>
    </div>
  );
}
