import { useCallback, useState } from 'react';

const KEY = 'voice-chess:settings';
const DEFAULTS = { sounds: true, speakPrompts: true, announceMoves: true, handsFree: false };

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

/** Player preferences, remembered in this browser. */
export function useSettings() {
  const [settings, setSettings] = useState(load);

  const update = useCallback((changes) => {
    setSettings((current) => {
      const next = { ...current, ...changes };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage can be unavailable (private windows); the setting still applies for this visit.
      }
      return next;
    });
  }, []);

  return [settings, update];
}
