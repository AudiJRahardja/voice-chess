import { useEffect, useRef } from 'react';

/** Move list in two-column (white/black) notation, auto-scrolled to the latest move. */
export function MoveHistory({ history }) {
  const listRef = useRef(null);
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [history.length]);

  const latest = history.length;
  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push({ number: i / 2 + 1, white: history[i]?.san, black: history[i + 1]?.san });
  }

  return (
    <section className="panel history" aria-labelledby="history-heading">
      <h2 id="history-heading">Moves</h2>
      {rows.length === 0 ? (
        <p className="muted">No moves yet.</p>
      ) : (
        <ol className="history-list" ref={listRef}>
          {rows.map((row) => (
            <li key={row.number}>
              <span className="move-number">{row.number}.</span>
              <span className={latest === row.number * 2 - 1 ? 'history-latest' : undefined}>{row.white}</span>
              <span className={latest === row.number * 2 ? 'history-latest' : undefined}>{row.black ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
