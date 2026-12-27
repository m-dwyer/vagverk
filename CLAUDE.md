# Vågverk

Browser-only app: SolidJS 2, Vite 8, Pixi.js 8, TypeScript 7 (strict). It makes single-cycle
waveforms and exports WAV files for the Elektron Digitakt II and Tonverk.

To make sounds from a description, follow `.claude/skills/vagverk-sounds/SKILL.md`.

## Commands

- `mise install`, then `mise run setup`: install tools and dependencies
- `mise run dev`: dev server
- `mise run sounds -- <command>`: make and check sets of sounds from the command line
- `mise run build`: production build
- `mise run test`: Vitest
- `mise run lint`: Biome check (`pnpm format` to write fixes)
- `mise run typecheck`: `tsc --noEmit`
- `mise run check`: lint, typecheck and test
- `mise run hardware-test`: write hardware test files to `hardware-test/`
- `mise run e2e-setup`: download the browser for the browser tests
- `mise run e2e`: browser tests (Playwright)

Browser tests use the production build on port 4173 and need about four minutes; run them after
changes to `src/ui`, `src/viz`, `src/audio` or `src/state`. They compete for the machine, so do not
raise the worker count.

Tests run in parallel by file, so split slow sweeps into separate files rather than raising timeouts.

## Directory map

- `src/model`: recipe, pitch, styles, randomise
- `src/dsp`: rendering
- `src/export`: WAV, naming, zip
- `src/state`: history, presets, app store
- `src/audio`: player
- `src/viz`: Pixi scope
- `src/ui`: components
- `src/batch`: sets of sounds: parsing, making, measuring
- `cli`: the command-line tool
- `tests/fixtures/step1.json` is a frozen reference of the first version's output; never regenerate
  it to make a test pass

Pure layers must not import Solid, Pixi or the DOM.

## Rules for all code

- ESM TypeScript. Every relative import has its real extension (`./pitch.ts`, `./App.tsx`), because
  Node runs some files directly.
- Erasable syntax only: no enums, namespaces or constructor parameter properties. Use `import type`
  for types.
- `src/model`, `src/dsp`, `src/export`, `src/state/history.ts` are pure: no Solid, Pixi, DOM or
  `Math.random()`. Everything is deterministic from its inputs. The exception is
  `src/export/download.ts`, which may use the DOM.
- `noUncheckedIndexedAccess` is ON. For typed-array reads in DSP loops use `arr[i]!`. Elsewhere
  handle `undefined`.
- 2-space indent, single quotes, semicolons, trailing commas, 100 columns.
- Comments only where the reason is not obvious from the code.
- Never use `window.alert/confirm/prompt`.

### Solid 2 rules (NOT Solid 1, NOT React)

- Import `createSignal, createMemo, createEffect, onSettled, For, Show, createContext, useContext,
  flush` from `solid-js`; `render` from `@solidjs/web`. JSX import source is `@solidjs/web`.
- `createEffect(compute, apply)` ALWAYS takes two functions. `compute` tracks; `apply` does side
  effects and may return a cleanup.
- `onMount` does not exist: use `onSettled(() => { ...; return cleanup; })`.
- Setters apply on the next microtask: reading a signal right after setting it returns the OLD
  value. Use updater functions `setX((prev) => ...)`, or pass the new value along.
- Never write signals in a component body, memo or effect compute. Write them in event handlers,
  effect apply functions or `onSettled`.
- Never destructure props. Never read signals or props at the top level of a component body; read
  them in JSX, memos, effects or handlers.
- At the call site pass values: `<X value={count()} />`.
- `<For each={list()}>{(item, index) => ...}</For>`: item is a plain value, `index` is an accessor.
- No `classList`: use `class={['a', { active: isActive() }]}`. Attributes are lowercase
  (`tabindex`, `for`); handlers are camelCase (`onClick`, `onInput`).
- `ref={(el) => { ... }}`. A ref runs before the element is attached; do layout work in
  `onSettled`.
- Event handlers bind once: put conditions inside the handler.

## Device facts

- Both devices call MIDI 60 C5.
- Digitakt II is natively 48 kHz 16-bit.
- Tonverk factory wavetables are 48 kHz 32-bit float, mono, 2048 samples per wave, up to 64 waves,
  with only a 16-byte `fmt ` chunk and `data`.
- Tonverk needs samples of at least 96 samples.
- `_wt<N>` at the end of a Tonverk file name sets the wave size and a final `r` turns interpolation
  off, so never use `_wt` in names for anything else.
- Not yet confirmed on hardware: which note plays at original pitch, whether `smpl` loop points are
  read, and clean looping of very short files.
