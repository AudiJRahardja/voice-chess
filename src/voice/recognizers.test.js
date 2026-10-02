import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENGINES, defaultEngine, resolveEngine } from './recognizers.js';

afterEach(() => vi.restoreAllMocks());

const support = ({ onDevice, browser }) => {
  vi.spyOn(ENGINES['on-device'], 'supported').mockReturnValue(onDevice);
  vi.spyOn(ENGINES.browser, 'supported').mockReturnValue(browser);
};

describe('speech engines', () => {
  it('both offer the same interface', () => {
    for (const engine of Object.values(ENGINES)) {
      expect(typeof engine.listenOnce).toBe('function');
      expect(typeof engine.listenContinuously).toBe('function');
      expect(typeof engine.label).toBe('string');
    }
  });

  it('defaults to the on-device model wherever it can run', () => {
    support({ onDevice: true, browser: true });
    expect(defaultEngine()).toBe('on-device');
    support({ onDevice: false, browser: true });
    expect(defaultEngine()).toBe('browser');
  });

  it('honours the chosen engine, and falls back when it cannot run', () => {
    support({ onDevice: true, browser: true });
    expect(resolveEngine('browser').id).toBe('browser');
    support({ onDevice: true, browser: false }); // e.g. Firefox: no Web Speech API
    expect(resolveEngine('browser').id).toBe('on-device');
    support({ onDevice: false, browser: true });
    expect(resolveEngine('on-device').id).toBe('browser');
  });

  it('treats an unknown stored choice as the default', () => {
    support({ onDevice: true, browser: true });
    expect(resolveEngine('something-old').id).toBe('on-device');
  });
});
