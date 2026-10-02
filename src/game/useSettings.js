import { useCallback, useState } from 'react';
import { defaultEngine } from '../voice/recognizers.js';

const KEY = 'voice-chess:settings';
const DEFAULTS = { sounds: true, speakPrompts: true, announceMoves: true, handsFree: false, speechEngine: null };

function load() {
  try {
    const stored = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    return { ...stored, speechEngine: stored.speechEngine ?? defaultEngine() };
  } catch {
    return { ...DEFAULTS, speechEngine: defaultEngine() };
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
