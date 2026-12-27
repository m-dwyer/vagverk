import { createEffect, createMemo, onSettled, useContext } from 'solid-js';
import { displayNote, midiToHz } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';
import type { Scope, ScopeFrame } from '../viz/scope.ts';
import { createScope } from '../viz/scope.ts';
import { readScopeColours } from './look.ts';

function tuning(cents: number): string {
  if (Math.abs(cents) < 0.05) return 'in tune';
  return `${Math.abs(cents).toFixed(1)} cents ${cents > 0 ? 'sharp' : 'flat'}`;
}

export function Display() {
  const studio = useContext(StudioContext);
  let host!: HTMLDivElement;
  let scope: Scope | undefined;
  let latest: ScopeFrame | undefined;
  let latestTable: { count: number; shapes: Float32Array } | null = null;
  let latestPosition = 0;
  let latestView: 'wave' | 'table' = 'wave';

  // An auditioned variation is a single wave, whatever the document is doing.
  const movement = createMemo(() => studio.moving() && studio.variations.auditioned() === null);
  const tableView = createMemo(
    () => movement() && studio.view() === 'table' && studio.terrain() !== null,
  );

  function drag(event: PointerEvent) {
    if (!tableView() || !host.hasPointerCapture(event.pointerId)) return;
    const box = host.getBoundingClientRect();
    const p = (event.clientX - box.left - 24) / (box.width - 48);
    studio.setPosition(Math.max(0, Math.min(1, p)));
  }

  onSettled(() => {
    let disposed = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void createScope(host, studio.phase, reducedMotion, readScopeColours()).then((created) => {
      if (disposed) {
        created.destroy();
        return;
      }
      scope = created;
      // The look may have changed while the scope was starting.
      created.setColours(readScopeColours());
      created.setTable(latestTable);
      created.setPosition(latestPosition);
      created.setView(latestView);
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
    () => studio.terrain(),
    (table) => {
      latestTable = table;
      scope?.setTable(table);
    },
  );

  createEffect(
    () => studio.position(),
    (position) => {
      latestPosition = position;
      scope?.setPosition(position);
    },
  );

  createEffect(
    () => (tableView() ? 'table' : 'wave'),
    (view) => {
      latestView = view;
      scope?.setView(view);
    },
  );

  createEffect(
    () => studio.look(),
    () => {
      scope?.setColours(readScopeColours());
    },
  );

  const readout = () => {
    const { midi } = studio.heard();
    const pitch = [displayNote(midi), `MIDI ${midi}`, `${midiToHz(midi).toFixed(1)} Hz`];
    if (movement()) {
      const { waves } = studio.doc().table;
      return [
        ...(studio.side() === 'end' ? ['End sound'] : []),
        `Wave ${Math.round(studio.position() * (waves - 1)) + 1} of ${waves}`,
        ...pitch,
      ].join(' · ');
    }
    const { length, cycles, cents } = studio.loop().plan;
    const { items, auditionId } = studio.variations;
    const number = items().findIndex((item) => item.id === auditionId()) + 1;
    return [
      ...(number > 0 ? [`Variation ${number}`] : []),
      ...pitch,
      `${length} samples, ${cycles} ${cycles === 1 ? 'cycle' : 'cycles'}`,
      tuning(cents),
    ].join(' · ');
  };

  return (
    <section class="display">
      <div
        class="display-canvas"
        role="img"
        aria-label={
          tableView()
            ? `Wavetable: ${studio.heard().source}, ${studio.doc().table.waves} waves`
            : `Waveform: ${studio.heard().source}, ${displayNote(studio.heard().midi)}`
        }
        style={tableView() ? 'touch-action: pan-y' : ''}
        ref={(el) => {
          host = el;
        }}
        onPointerDown={(event) => {
          if (tableView()) host.setPointerCapture(event.pointerId);
        }}
        onPointerMove={drag}
      />
      <p class="readout">{readout()}</p>
    </section>
  );
}
