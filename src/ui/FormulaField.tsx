import { createSignal, onSettled, Show, useContext } from 'solid-js';
import { encodeCycles } from '../dsp/cycles.ts';
import { FORMULA_EXAMPLES, formulaCycles, parseFormula } from '../model/formula.ts';
import { StudioContext } from '../state/studio.ts';
import { Select } from './Pitch.tsx';

const PAUSE_MS = 400;
const SILENCE = 'This makes silence.';

const EXAMPLE_OPTIONS = [
  { value: '', label: 'Choose an example' },
  ...FORMULA_EXAMPLES.map((example) => ({ value: example.text, label: example.label })),
];

export function FormulaField() {
  const studio = useContext(StudioContext);
  const [text, setText] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function settle() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    studio.endGesture();
  }

  function apply(typed: string) {
    setText(typed);
    if (typed.trim() === '') {
      setError(null);
      return;
    }
    const parsed = parseFormula(typed);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    const cycles = formulaCycles(parsed.formula);
    const own = cycles && encodeCycles(cycles);
    if (own === null) {
      setError(SILENCE);
      return;
    }
    setError(null);
    studio.previewOwn(own);
    clearTimeout(timer);
    timer = setTimeout(settle, PAUSE_MS);
  }

  onSettled(() => () => settle());

  return (
    <div class="panel">
      <div class="field" data-tip="formula-text">
        <label for="own-formula">Formula</label>
        <input
          class="text-input own-formula"
          type="text"
          id="own-formula"
          name="own-formula"
          maxlength={200}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="sin(2pi*x)"
          aria-invalid={error() === null ? 'false' : 'true'}
          aria-describedby="own-formula-error own-formula-help"
          value={text()}
          onInput={(e) => apply(e.currentTarget.value)}
          onChange={() => settle()}
        />
      </div>
      <div id="own-formula-error" role="status">
        <Show when={error()}>{(message) => <p class="own-error">{message()}</p>}</Show>
      </div>
      <Select
        id="own-formula-examples"
        label="Examples"
        tip="formula-examples"
        value={FORMULA_EXAMPLES.some((example) => example.text === text()) ? text() : ''}
        options={EXAMPLE_OPTIONS}
        onChange={(value) => {
          if (value === '') return;
          settle();
          apply(value);
          settle();
        }}
      />
      <p class="help" id="own-formula-help">
        x runs from 0 to 1 through the wave. Use m to make it move.
      </p>
    </div>
  );
}
