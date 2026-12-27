import { describe, expect, it } from 'vitest';
import { parseListening, parseSpeed } from '../src/state/settings.ts';

describe('the Scan speed in a session', () => {
  it('keeps a speed that was saved', () => {
    expect(parseSpeed('slow')).toBe('slow');
    expect(parseSpeed('fast')).toBe('fast');
  });

  it('never brings back off', () => {
    expect(parseSpeed('off')).toBe('slow');
  });

  it('gives slow for a missing or unknown value', () => {
    expect(parseSpeed(undefined)).toBe('slow');
    expect(parseSpeed(3)).toBe('slow');
  });
});

describe('listening settings in a session', () => {
  it('gives an old session the defaults', () => {
    expect(parseListening({})).toEqual({ autoPlay: true, played: false });
  });

  it('keeps what was saved', () => {
    expect(parseListening({ autoPlay: false, played: true })).toEqual({
      autoPlay: false,
      played: true,
    });
  });
});
