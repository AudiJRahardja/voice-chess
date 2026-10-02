import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { describeSelection, describeSquare, startSquare, stepSquare } from '../game/boardCursor.js';
import { describeMove } from '../voice/describeMove.js';
import { PromotionPicker } from './PromotionPicker.jsx';

const HIGHLIGHT = {
  // Nearly opaque, so it reads as the same gold on cream and navy squares (see-through yellow turns olive on navy).
  lastMove: { background: 'rgba(240, 196, 70, 0.78)' },
  selected: { background: 'rgba(56, 189, 248, 0.5)' },
  target: { background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)' },
  capture: { background: 'radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.35) 60%)' },
  cursor: { boxShadow: 'inset 0 0 0 4px #f59e0b' },
};

const PROPOSED_ARROW = 'rgba(56, 189, 248, 0.85)';

const BOARD_LABEL =
  'Chess board. Arrow keys move around the board; Enter or Space picks up a piece and puts it down; Escape lets go.';

/**
 * Interactive board: drag-and-drop, click-to-move, or the keyboard (arrow
 * keys + Enter). A pawn reaching the last rank asks which piece to promote
 * to. Moves awaiting the player's yes/no (or "which one?") are drawn as arrows.
 *
 * Screen readers can't use the drawn squares, so the board is one focusable
 * "application" whose live region says what's under the cursor.
 */
export function Board({ game, fen, playerColor, canMove, lastMove, onMove, proposedMoves = [] }) {
  const [selected, setSelected] = useState(null);
  const [cursor, setCursor] = useState(() => startSquare(playerColor));
  const [showCursor, setShowCursor] = useState(false);
  const [promotion, setPromotion] = useState(null);
  const [message, setMessage] = useState('');
  const boardRef = useUntabbable();
  const fromPointer = useRef(false);
  const returnFocus = useRef(null);
  const quietFocus = useRef(false);

  const targets = useMemo(
    () => (selected ? game.moves({ square: selected, verbose: true }) : []),
    // game is a stable mutable instance; fen is what changes when the position does
    [selected, fen],
  );

  // A takeback or new game drops whatever was half done.
  useEffect(() => {
    setSelected(null);
    setPromotion(null);
  }, [fen]);
  useEffect(() => setCursor(startSquare(playerColor)), [playerColor]);

  const isOwnPiece = (piece) => piece?.color === playerColor;

  const play = (move) => {
    const result = onMove(move);
    setMessage(result ? `You played ${describeMove(result)}.` : 'That move isn’t legal.');
    return Boolean(result);
  };

  /** Plays from → to, or opens the promotion picker first. */
  const tryMove = (from, to) => {
    const promotes = game.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion);
    if (!promotes) return play({ from, to });
    returnFocus.current = { element: document.activeElement, cursor: showCursor };
    setPromotion({ from, to });
    return false;
  };

  const closePromotion = (piece) => {
    const pending = promotion;
    setPromotion(null);
    if (piece) play({ ...pending, promotion: piece });
    else setMessage('Promotion cancelled.');
    const { element, cursor: hadCursor } = returnFocus.current;
    if (element === boardRef.current) {
      quietFocus.current = true; // keep "You played…" rather than re-reading the square
      boardRef.current?.focus();
      setShowCursor(hadCursor);
    }
  };

  /** A click, or Enter / Space on the cursor: pick up, put down or let go of a piece. */
  const activate = (square) => {
    setCursor(square);
    if (!canMove) {
      setMessage(game.isGameOver() ? 'The game is over.' : 'Wait — it’s Stockfish’s turn.');
      return;
    }
    const piece = game.get(square);
    if (selected && targets.some((m) => m.to === square)) {
      setSelected(null);
      tryMove(selected, square);
    } else if (isOwnPiece(piece) && square !== selected) {
      setSelected(square);
      setMessage(describeSelection(square, piece, game.moves({ square, verbose: true })));
    } else {
      setMessage(selected ? 'Let go of the piece.' : `${describeSquare(game, square, playerColor)}. Nothing to pick up.`);
      setSelected(null);
    }
  };

  const onKeyDown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = stepSquare(cursor, event.key, playerColor);
    if (next) {
      setCursor(next);
      setMessage(describeSquare(game, next, playerColor, { selected, targets }));
    } else if ((event.key === 'Enter' || event.key === ' ') && showCursor) {
      // Only while the keyboard cursor is in use: after a mouse click, Space is still "speak".
      activate(cursor);
    } else if (event.key === 'Escape') {
      // Let go of the piece, and let the page-wide Escape (cancel question, stop listening) run too.
      if (selected) {
        setSelected(null);
        setMessage('Let go of the piece.');
      }
      return;
    } else {
      return; // everything else is a page-wide shortcut (M, Space, Y, N, B…)
    }
    event.preventDefault();
    event.stopPropagation();
    setShowCursor(true);
  };

  const squareStyles = {};
  const addStyle = (square, style) => (squareStyles[square] = { ...squareStyles[square], ...style });
  if (lastMove) {
    addStyle(lastMove.from, HIGHLIGHT.lastMove);
    addStyle(lastMove.to, HIGHLIGHT.lastMove);
  }
  if (selected) addStyle(selected, HIGHLIGHT.selected);
  for (const m of targets) addStyle(m.to, m.captured ? HIGHLIGHT.capture : HIGHLIGHT.target);
  if (showCursor) addStyle(cursor, HIGHLIGHT.cursor);

  return (
    <div className="board-wrap">
      <div
        className="board"
        ref={boardRef}
        tabIndex={0}
        role="application"
        aria-label={BOARD_LABEL}
        onKeyDown={onKeyDown}
        onPointerDown={() => {
          fromPointer.current = true;
          setShowCursor(false);
        }}
        onFocus={(event) => {
          if (event.target !== event.currentTarget) return;
          if (!fromPointer.current && !quietFocus.current) {
            setShowCursor(true);
            setMessage(describeSquare(game, cursor, playerColor, { selected, targets }));
          }
          fromPointer.current = false;
          quietFocus.current = false;
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setShowCursor(false);
        }}
      >
        {/* The drawn squares carry no text a screen reader could use; the live region below stands in. */}
        <div aria-hidden="true">
          <Chessboard
            options={{
              id: 'main-board',
              position: fen,
              boardOrientation: playerColor === 'w' ? 'white' : 'black',
              allowDragging: canMove && !promotion,
              canDragPiece: ({ piece }) => piece?.pieceType[0] === playerColor,
              onPieceDrop: ({ sourceSquare, targetSquare }) => {
                setSelected(null);
                return targetSquare ? tryMove(sourceSquare, targetSquare) : false;
              },
              onSquareClick: ({ square }) => !promotion && activate(square),
              squareStyles,
              arrows: proposedMoves.map((m) => ({ startSquare: m.from, endSquare: m.to, color: PROPOSED_ARROW })),
              allowDrawingArrows: false,
              darkSquareStyle: { backgroundColor: 'var(--square-dark)' },
              lightSquareStyle: { backgroundColor: 'var(--square-light)' },
              animationDurationInMs: 250,
            }}
          />
        </div>
        <p className="visually-hidden" aria-live="polite">
          {message}
        </p>
      </div>
      {promotion && (
        <PromotionPicker
          square={promotion.to}
          color={playerColor}
          onChoose={closePromotion}
          onCancel={() => closePromotion(null)}
        />
      )}
    </div>
  );
}

/**
 * The drag library makes every piece focusable (a Tab stop, and focusable by
 * click), and its keyboard sensor then treats Space/Enter on a focused piece
 * as "pick it up". Clicking a piece and pressing Space to speak started an
 * invisible keyboard drag that left a ghost copy of the piece on its old
 * square after the move. The board itself is the one focus target (arrow
 * keys move within it), so strip focusability from everything inside —
 * including pieces re-rendered after each move.
 */
function useUntabbable() {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const untab = () => root.querySelectorAll('[tabindex]').forEach((el) => el !== root && el.removeAttribute('tabindex'));
    untab();
    const observer = new MutationObserver(untab);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['tabindex'] });
    return () => observer.disconnect();
  }, []);
  return ref;
}
