import { useEffect, useRef } from 'react';

/**
 * Single-key shortcuts, for players who can't use a mouse. Letters are
 * ignored while typing in a text box, so they never get in the way of
 * typing a move; Escape works everywhere.
 *
 * Screen reader note: in browse mode, screen readers use single letters for
 * their own navigation. Switch to focus/forms mode (or just use the move
 * box — typing "yes", "where is my queen", etc. works there too).
 */
export const SHORTCUTS = [
  ['M or Space', 'Speak a move (hands-free: start listening, like saying “make move”)'],
  ['T or /', 'Type a move or question'],
  ['Y / N', 'Answer yes or no to the question on screen'],
  ['Escape', 'Cancel the question, stop listening and stop talking'],
  ['L', 'Hear the last move'],
  ['R', 'Repeat the last message'],
  ['B', 'Hear where all the pieces are'],
];

const isTyping = (target) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * @param {{
 *   voice: ReturnType<typeof import('./useVoiceControl.js').useVoiceControl>,
 *   commands: ReturnType<typeof import('./useMoveCommands.js').useMoveCommands>,
 *   inputId: string,
 * }} options
 */
export function useKeyboardShortcuts({ voice, commands, inputId }) {
  // One listener for the page's lifetime, always calling the latest render's handlers.
  const latest = useRef(null);
  latest.current = { voice, commands };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const { voice, commands } = latest.current;

      if (event.key === 'Escape') {
        voice.interrupt();
        if (commands.pending) commands.reject();
        return;
      }
      if (isTyping(event.target)) return;
      // Space and Enter on a focused button already click it.
      const onButton = event.target instanceof HTMLElement && ['BUTTON', 'A'].includes(event.target.tagName);

      const key = event.key.toLowerCase();
      const run = (action) => {
        event.preventDefault();
        action();
      };

      if (key === 'm' || (key === ' ' && !onButton)) run(voice.activate);
      else if (key === 't' || key === '/') run(() => document.getElementById(inputId)?.focus());
      else if (key === 'y' && commands.pending?.kind === 'confirm') run(() => (voice.interrupt(), commands.confirm()));
      else if (key === 'n' && commands.pending) run(() => (voice.interrupt(), commands.reject()));
      else if (key === 'l') run(() => voice.ask('what was the last move'));
      else if (key === 'r') run(() => voice.ask('repeat'));
      else if (key === 'b') run(() => voice.ask('describe the board'));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputId]);
}
