import { useEffect, useRef } from 'react';

const CHOICES = [
  ['q', 'Queen', '♕', '♛'],
  ['r', 'Rook', '♖', '♜'],
  ['b', 'Bishop', '♗', '♝'],
  ['n', 'Knight', '♘', '♞'],
];

/**
 * Asks which piece a pawn promotes to, over the board. The queen is focused
 * first, so Enter picks it; Q / R / B / N pick directly, arrow keys move
 * between the choices, Escape cancels. Focus stays inside while it's open.
 */
export function PromotionPicker({ square, color, onChoose, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
  }, []);

  const onKeyDown = (event) => {
    // Handled here so the page-wide shortcuts (B = describe board, R = repeat…) don't fire.
    const key = event.key.toLowerCase();
    const buttons = [...ref.current.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    const focus = (i) => buttons[(i + buttons.length) % buttons.length].focus();
    const choice = CHOICES.find(([piece]) => piece === key);

    if (event.key === 'Escape') onCancel();
    else if (choice && !event.ctrlKey && !event.metaKey && !event.altKey) onChoose(choice[0]);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') focus(index + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') focus(index - 1);
    else if (event.key === 'Tab') focus(index + (event.shiftKey ? -1 : 1));
    else if (event.key === 'Enter' || event.key === ' ') return event.stopPropagation();
    else if (event.key.length === 1) return event.stopPropagation(); // swallow other letters too
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="promotion-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className="promotion-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-title"
        ref={ref}
        onKeyDown={onKeyDown}
      >
        <h2 id="promotion-title">Promote on {square} to…</h2>
        <div className="promotion-choices">
          {CHOICES.map(([piece, label, white, black]) => (
            <button key={piece} type="button" className="promotion-choice" onClick={() => onChoose(piece)}>
              <span className="promotion-glyph" aria-hidden="true">
                {color === 'w' ? white : black}
              </span>
              <span>
                {label} <kbd aria-hidden="true">{piece.toUpperCase()}</kbd>
              </span>
            </button>
          ))}
        </div>
        <button type="button" className="secondary promotion-cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
