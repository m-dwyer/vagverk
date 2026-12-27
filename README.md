# Vågverk

A browser app for making single-cycle waveforms and exporting them as WAV files for the Elektron
Digitakt II and Tonverk.

## Getting started

```sh
mise install
mise run setup
mise run dev
```

Other tasks:

- `mise run build`: production build
- `mise run test`: tests
- `mise run lint`: Biome lint and format check
- `mise run typecheck`: TypeScript check
- `mise run check`: lint, typecheck and tests
- `mise run hardware-test`: write test files and a checklist to `hardware-test/`

## File names

Exported files are named after what is in them, for example `C3-m36_saw-fold_sc_7F3A.wav`:

- `C3`: the key, in Elektron numbering, where MIDI 60 is C5
- `m36`: the MIDI note
- `saw-fold`: the base wave and the strongest shaping
- `sc`: single cycle
- `7F3A`: a 4-character ID computed from the whole recipe

Vågverk is an independent project and is not affiliated with Elektron.
