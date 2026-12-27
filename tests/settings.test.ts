import { describe, expect, it } from 'vitest';
import { parseListening } from '../src/state/settings.ts';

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
