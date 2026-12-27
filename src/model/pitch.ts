export const NOTE_NAMES = [
  'C',
  'Cs',
  'D',
  'Ds',
  'E',
  'F',
  'Fs',
  'G',
  'Gs',
  'A',
  'As',
  'B',
] as const;

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function elektronNote(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12)}`;
}

export function displayNote(midi: number): string {
  return elektronNote(midi).replace('s', '♯');
}

export function centsBetween(actualHz: number, targetHz: number): number {
  return 1200 * Math.log2(actualHz / targetHz);
}

export interface LoopPlan {
  cycles: number;
  length: number;
  hz: number;
  cents: number;
}

export function planLoop(
  midi: number,
  sampleRate: number,
  minSamples = 96,
  toleranceCents = 2,
  maxCycles = 32,
): LoopPlan {
  const targetHz = midiToHz(midi);
  const planFor = (cycles: number): LoopPlan => {
    const length = Math.round((cycles * sampleRate) / targetHz);
    const hz = (cycles * sampleRate) / length;
    return { cycles, length, hz, cents: centsBetween(hz, targetHz) };
  };
  let best: LoopPlan | undefined;
  for (let cycles = 1; cycles <= maxCycles; cycles++) {
    const plan = planFor(cycles);
    if (plan.length < minSamples) continue;
    if (Math.abs(plan.cents) <= toleranceCents) return plan;
    if (!best || Math.abs(plan.cents) < Math.abs(best.cents)) best = plan;
  }
  return best ?? planFor(maxCycles);
}
