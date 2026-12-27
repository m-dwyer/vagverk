import { createEffect, onSettled, useContext } from 'solid-js';
import { displayNote, midiToHz } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';
import type { Scope, ScopeFrame } from '../viz/scope.ts';
import { createScope } from '../viz/scope.ts';
import { readScopeColours } from './theme.ts';

function tuning(cents: number): string {
  if (Math.abs(cents) < 0.05) return 'in tune';
  return `${Math.abs(cents).toFixed(1)} cents ${cents > 0 ? 'sharp' : 'flat'}`;
}

export function Display() {
  const studio = useContext(StudioContext);
  let host!: HTMLDivElement;
  let scope: Scope | undefined;
  let latest: ScopeFrame | undefined;

  onSettled(() => {
    let disposed = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void createScope(host, studio.phase, reducedMotion, readScopeColours()).then((created) => {
      if (disposed) {
        created.destroy();
        return;
      }
      scope = created;
      // The theme may have changed while the scope was starting.
      created.setColours(readScopeColours());
      if (latest) created.update(latest);
    });
    return () => {
      disposed = true;
      scope?.destroy();
      scope = undefined;
    };
  });

  createEffect(
    () => studio.scopeFrame(),
    (frame) => {
      latest = frame;
      scope?.update(frame);
    },
  );

  createEffect(
    () => studio.theme(),
    () => {
      scope?.setColours(readScopeColours());
    },
  );

  const readout = () => {
    const { midi } = studio.heard();
    const { length, cycles, cents } = studio.loop().plan;
    const { items, auditionId } = studio.variations;
    const number = items().findIndex((item) => item.id === auditionId()) + 1;
    return [
      ...(number > 0 ? [`Variation ${number}`] : []),
      displayNote(midi),
      `MIDI ${midi}`,
      `${midiToHz(midi).toFixed(1)} Hz`,
      `${length} samples, ${cycles} ${cycles === 1 ? 'cycle' : 'cycles'}`,
      tuning(cents),
    ].join(' · ');
  };

  return (
    <section class="display">
      <div
        class="display-canvas"
        role="img"
        aria-label={`Waveform: ${studio.heard().source}, ${displayNote(studio.heard().midi)}`}
        ref={(el) => {
          host = el;
        }}
      />
      <p class="readout">{readout()}</p>
    </section>
  );
}
