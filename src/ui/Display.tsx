import { createEffect, onSettled, useContext } from 'solid-js';
import { displayNote, midiToHz } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';
import type { Scope, ScopeFrame } from '../viz/scope.ts';
import { createScope } from '../viz/scope.ts';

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
    void createScope(host, studio.phase, reducedMotion).then((created) => {
      if (disposed) {
        created.destroy();
        return;
      }
      scope = created;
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

  const readout = () => {
    const { midi } = studio.doc().recipe;
    const { length, cycles, cents } = studio.loop().plan;
    return [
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
        aria-label={`Waveform: ${studio.doc().recipe.source}, ${displayNote(studio.doc().recipe.midi)}`}
        ref={(el) => {
          host = el;
        }}
      />
      <p class="readout">{readout()}</p>
    </section>
  );
}
