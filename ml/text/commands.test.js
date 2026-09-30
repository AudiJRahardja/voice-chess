import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { interpretTranscript } from '../../src/voice/interpret.js';
import { findWakePhrase } from '../../src/voice/replies.js';
import { generateCommands, meansCommand, render } from './commands.js';

describe('render', () => {
  it('writes squares as the parser reads them, and spells them for TTS', () => {
    expect(render(['knight to', { square: 'a3' }])).toEqual({ text: 'knight to a3', tts: 'knight to ay three' });
    expect(render([{ file: 'e' }, 'takes', { square: 'd5' }])).toEqual({ text: 'e takes d5', tts: 'ee takes dee five' });
  });
});

describe('generateCommands', { timeout: 60_000 }, () => {
  const commands = generateCommands({ count: 1500, seed: 7 });

  it('is deterministic for a seed', () => {
    expect(generateCommands({ count: 50, seed: 7 })).toEqual(commands.slice(0, 50));
    expect(generateCommands({ count: 50, seed: 8 })).not.toEqual(commands.slice(0, 50));
  });

  it('produces every kind of utterance', () => {
    const kinds = new Set(commands.map((c) => c.kind));
    expect([...kinds].sort()).toEqual(['correction', 'move', 'query', 'reply', 'wake', 'wake+move']);
  });

  it('only keeps move phrases the voice core resolves to the intended move', () => {
    for (const c of commands.filter((c) => c.kind === 'move')) {
      const result = interpretTranscript(c.text, new Chess(c.fen));
      expect(result.status, c.text).toBe('matched');
      expect(result.move.san, c.text).toBe(c.expect);
    }
  });

  it('puts a wake phrase in front of hands-free moves', () => {
    for (const c of commands.filter((c) => c.kind === 'wake+move' || c.kind === 'wake')) {
      expect(findWakePhrase(c.text), c.text).not.toBeNull();
    }
  });

  it('never leaves a bare square or digit in the TTS text', () => {
    for (const c of commands) expect(c.tts, c.text).not.toMatch(/\d/);
  });

  it('every generated label passes the label check', () => {
    for (const c of commands) expect(meansCommand(c, c.text), `${c.kind}: ${c.text}`).toBe(true);
  });

  it('rejects a label that says something else', () => {
    const move = commands.find((c) => c.kind === 'move');
    expect(meansCommand(move, 'describe the board')).toBe(false);
    expect(meansCommand({ kind: 'reply', fen: null, expect: 'yes' }, 'no')).toBe(false);
  });

  it('varies the phrasing', () => {
    const moves = commands.filter((c) => c.kind === 'move');
    expect(new Set(moves.map((c) => c.text)).size).toBeGreaterThan(moves.length * 0.6);
  });
});
