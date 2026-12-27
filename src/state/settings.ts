export interface Listening {
  /** A short note when a style, a preset or Randomise is chosen. */
  autoPlay: boolean;
  /** Whether the person has started a sound with Play, Space or a key. */
  played: boolean;
}

/** Sessions saved before these settings get the defaults. */
export function parseListening(saved: { autoPlay?: unknown; played?: unknown }): Listening {
  return { autoPlay: saved.autoPlay !== false, played: saved.played === true };
}
