import { createMemo, useContext } from 'solid-js';
import { displayNote } from '../model/pitch.ts';
import type { ShotKind } from '../model/shot.ts';
import { StudioContext } from '../state/studio.ts';

export const KIND_LABELS: Record<ShotKind, string> = {
  kick: 'Kick',
  tom: 'Tom',
  snare: 'Snare',
  clap: 'Clap',
  hat: 'Hat',
  zap: 'Zap',
  perc: 'Perc',
  noise: 'Noise',
};

// The top edge from left to right, then the bottom edge back.
function outline(peaks: Float32Array): string {
  const columns = peaks.length / 2;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i < columns; i++) {
    top.push(`${i + 0.5} ${(50 - peaks[2 * i + 1]! * 46).toFixed(2)}`);
    bottom.push(`${i + 0.5} ${(50 - peaks[2 * i]! * 46).toFixed(2)}`);
  }
  return `M${top.join('L')}L${bottom.reverse().join('L')}Z`;
}

export function HitDisplay() {
  const studio = useContext(StudioContext);

  const path = createMemo(() => {
    const peaks = studio.shotPeaks();
    return peaks ? outline(peaks) : '';
  });
  const readout = () => {
    const { kind, midi } = studio.shot();
    return `${KIND_LABELS[kind]} · ${displayNote(midi)} · ${studio.shotSeconds().toFixed(2)} s`;
  };

  return (
    <section class="hit-display">
      <div
        class="hit-screen"
        role="img"
        aria-label={`Hit waveform: ${KIND_LABELS[studio.shot().kind]}, ${displayNote(studio.shot().midi)}`}
      >
        <svg class="hit-wave" viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="50" x2="480" y2="50" />
          <path d={path()} />
        </svg>
      </div>
      <p class="readout">{readout()}</p>
    </section>
  );
}
