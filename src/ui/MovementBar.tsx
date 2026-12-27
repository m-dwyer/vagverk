import { For, Show, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';
import { Range } from './Range.tsx';
import { ChordSelect, LengthSelect, SweepsSelect } from './StackSection.tsx';

const VIEWS = [
  { id: 'table', label: 'Table' },
  { id: 'wave', label: 'Wave' },
  { id: 'loop', label: 'Loop' },
] as const;
const SIDES = [
  { id: 'start', label: 'Start' },
  { id: 'end', label: 'End' },
] as const;
const SCANS = [
  { id: 'off', label: 'Off' },
  { id: 'slow', label: 'Slow' },
  { id: 'fast', label: 'Fast' },
] as const;

function Choice<T extends string>(props: {
  name: string;
  legend: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  showLegend?: boolean;
}) {
  return (
    <div class="choice">
      {/* The legend already names the group for screen readers. */}
      <Show when={props.showLegend}>
        <span class="choice-label" aria-hidden="true">
          {props.legend}
        </span>
      </Show>
      <fieldset class="group">
        <legend class="visually-hidden">{props.legend}</legend>
        <div class="segmented">
          <For each={props.options}>
            {(option) => (
              <label class="option" for={`${props.name}-${option.id}`}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`${props.name}-${option.id}`}
                  name={props.name}
                  value={option.id}
                  checked={props.value === option.id}
                  onChange={() => props.onChange(option.id)}
                />
                {option.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>
    </div>
  );
}

export function MovementBar() {
  const studio = useContext(StudioContext);

  return (
    <Show when={studio.moving() || studio.stacked()}>
      <div class="movement-bar">
        <Choice
          name="view"
          legend="View"
          options={VIEWS.filter((view) => studio.views().includes(view.id))}
          value={studio.view()}
          onChange={(v) => studio.setView(v)}
        />
        <Show when={studio.moving()}>
          <Choice
            name="edit"
            legend="Edit"
            showLegend
            options={SIDES}
            value={studio.side()}
            onChange={(v) => studio.setSide(v)}
          />
        </Show>
        <Show when={studio.moving() && !studio.stacked()}>
          <div class="position">
            <label for="position">Position</label>
            <Range
              id="position"
              min={0}
              max={1}
              step={0.01}
              value={studio.position()}
              onInput={(v) => studio.setPosition(v)}
            />
          </div>
          <Choice
            name="scan"
            legend="Scan"
            showLegend
            options={SCANS}
            value={studio.scan()}
            onChange={(v) => studio.setScan(v)}
          />
        </Show>
        <Show when={studio.stacked()}>
          <ChordSelect id="stack-chord" />
          <LengthSelect id="stack-seconds" />
          <Show when={studio.moving()}>
            <SweepsSelect id="stack-sweeps" />
          </Show>
        </Show>
      </div>
    </Show>
  );
}
