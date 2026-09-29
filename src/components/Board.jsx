import { useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';

const HIGHLIGHT = {
  lastMove: { background: 'rgba(255, 214, 10, 0.35)' },
  selected: { background: 'rgba(56, 189, 248, 0.5)' },
  target: { background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)' },
  capture: { background: 'radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.35) 60%)' },
};

const PROPOSED_ARROW = 'rgba(56, 189, 248, 0.85)';

/**
 * Interactive board supporting both drag-and-drop and click-to-move.
 * Promotions from the board always promote to a queen. Moves awaiting the
 * player's yes/no (or "which one?") are drawn as arrows.
 */
export function Board({ game, fen, playerColor, canMove, lastMove, onMove, proposedMoves = [] }) {
  const [selected, setSelected] = useState(null);

  const targets = useMemo(
    () => (selected ? game.moves({ square: selected, verbose: true }) : []),
    // game is a stable mutable instance; fen is what changes when the position does
    [selected, fen],
  );

  const tryMove = (from, to) => {
    const promotion = game
      .moves({ square: from, verbose: true })
      .some((m) => m.to === to && m.promotion)
      ? 'q'
      : undefined;
    return Boolean(onMove({ from, to, promotion }));
  };

  const isOwnPiece = (piece) => piece?.pieceType[0] === playerColor;

  const handleSquareClick = ({ square, piece }) => {
    if (!canMove) return;
    if (selected && targets.some((m) => m.to === square)) {
      tryMove(selected, square);
      setSelected(null);
    } else {
      setSelected(isOwnPiece(piece) && square !== selected ? square : null);
    }
  };

  const squareStyles = {};
  if (lastMove) {
    squareStyles[lastMove.from] = HIGHLIGHT.lastMove;
    squareStyles[lastMove.to] = HIGHLIGHT.lastMove;
  }
  if (selected) squareStyles[selected] = HIGHLIGHT.selected;
  for (const m of targets) squareStyles[m.to] = m.captured ? HIGHLIGHT.capture : HIGHLIGHT.target;

  return (
    <div className="board">
      <Chessboard
        options={{
          id: 'main-board',
          position: fen,
          boardOrientation: playerColor === 'w' ? 'white' : 'black',
          allowDragging: canMove,
          canDragPiece: ({ piece }) => isOwnPiece(piece),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            setSelected(null);
            return targetSquare ? tryMove(sourceSquare, targetSquare) : false;
          },
          onSquareClick: handleSquareClick,
          squareStyles,
          arrows: proposedMoves.map((m) => ({ startSquare: m.from, endSquare: m.to, color: PROPOSED_ARROW })),
          allowDrawingArrows: false,
          darkSquareStyle: { backgroundColor: '#7c8ea3' },
          lightSquareStyle: { backgroundColor: '#dfe6ee' },
          animationDurationInMs: 250,
        }}
      />
    </div>
  );
}
