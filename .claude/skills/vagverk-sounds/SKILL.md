---

name: vagverk-sounds
description: Make WAVs for the Elektron Digitakt II or Tonverk with this repo's command-line tool (single-cycle waveforms, wavetables, stereo loops, chords, drum hits and kits). Use when asked to make, bulk-generate or audition such sounds, or when somebody describes a sound in words ("dark, rolling, metallic, 132 BPM warehouse").
---

# Making sounds with Vågverk

You write a small JSON file (a set), run one command, read the measures, adjust, and hand over a
folder of WAVs. You have measures, not ears: **never claim how a sound sounds**. Say what was set
and what was measured, and ask the person to listen.

## Commands

Run from the repo root. `mise run sounds -- <command>` (or, with Node 24, `node cli/vagverk.ts
<command>`).

```sh
mise run sounds -- describe            # every style, source, setting, chord, preset (--json too)
mise run sounds -- make sounds/night.json --out sounds/night
mise run sounds -- check sounds/night  # reads the WAVs back; exit code 1 on problems
mise run sounds -- links sounds/night  # name and listening link per sound
mise run sounds -- --help              # add --help to a command for its flags
```

`describe` comes from the code and is always current. Trust it over this file.
For a single entry, flags work without a file: `make --style stab --count 8 --key A --out sounds/a`.

## Workflow

1. **Understand the request**: device, key, how many, which kinds (single waves, wavetables, loops,
   chords, hits). Ask only if the device is unknown and matters; otherwise use `"target": "both"`.
2. **Write a set file**, for example `sounds/<name>.json`. Start from a file in `examples/`. Prefer
   a few entries with clear roles over one big one. 4 to 8 sounds per entry is plenty to audition.
3. **Make** it: `make sounds/<name>.json --out sounds/<name>`.
4. **Read** the printed notes and `<out>/sounds.json` (per sound: `words` and `measures`). The set
   errors list every mistake and suggest the right name.
5. **Adjust and run again** when the words do not match the request. Re-running into the same
   folder needs `--force` (see Safety); a new `--out` avoids it.
6. **Check**: `check <out>`.
7. **Hand over**: the folder path; a short list of what is in it (entry, count, what it is for);
   three or four Listen links (from `<out>/README.md` or `links`); and that `<out>/README.md` has the
   loading steps for the device. Say which things you could not measure or confirm, and ask the
   person to listen. `vagverk-presets.json` imports the sounds into the web app for more editing.

## A set file

```json
{
  "name": "Night shift",
  "target": "both",
  "seed": 1,
  "key": "F",
  "sounds": [
    { "name": "Stab", "count": 8, "style": "stab", "macros": { "bright": [0.15, 0.3] } },
    { "name": "Drone", "count": 4, "style": "drone", "motion": [0.7, 1], "waves": 64 },
    { "name": "Chord", "count": 4, "preset": "Dub Chord", "amount": "nudge" },
    { "name": "Kit", "hits": "kit" }
  ]
}
```

## Words to settings

Each row was tried on the named style and compared by average measures with a plain set of that
style, all at C3. The arrows say what moved. "Meaning" rows have no measure for the word: they follow from
what the setting is documented to do, so say so.

| Word       | Settings                                                                                                                  | Evidence                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| dark       | `{"style": "stab", "macros": {"bright": 0.2}}`                                                                            | brightness down (.54 to .38; acid .65 to .23)                      |
| bright     | `{"style": "stab", "macros": {"bright": 0.8}}`                                                                            | brightness up (acid .65 to .92; stab only .54 to .58)              |
| heavy      | `{"style": "stab", "macros": {"body": 0.85}, "params": {"sub": [0.5, 0.9]}}`                                              | weight up (.40 to .81)                                             |
| thin       | `{"style": "stab", "macros": {"body": 0.2}, "params": {"sub": 0, "tilt": [0.3, 0.6]}}`                                    | weight down (.40 to .07)                                           |
| gritty     | `{"style": "stab", "macros": {"dirt": [0.4, 0.7]}}`                                                                       | richness up (.60 to .86)                                           |
| clean      | `{"style": "stab", "macros": {"dirt": 0}, "params": {"drive": 0, "fold": 0, "clip": 0, "bits": 0, "rate": 0, "comb": 0}}` | richness down (.60 to .47; no change on acid)                      |
| soft       | `{"style": "stab", "macros": {"bright": 0.3, "dirt": 0}, "params": {"drive": 0, "cutoff": [0.35, 0.55], "reso": 0}}`      | brightness down (.54 to .17), richness down                        |
| aggressive | `{"style": "stab", "macros": {"dirt": [0.5, 0.8]}, "params": {"drive": [0.6, 0.9], "clip": [0.3, 0.6]}}`                  | brightness up (.54 to .81), richness up                            |
| lo-fi      | `{"style": "stab", "params": {"bits": [0.5, 0.8], "rate": [0.4, 0.7]}}`                                                   | meaning (bit and rate crush); brightness up                        |
| hollow     | `{"style": "stab", "source": ["pulse", "triangle"], "params": {"oddEven": [0.7, 1]}}`                                     | meaning: removes even harmonics (their share fell from .50 to .07) |
| glassy     | `{"style": "metallic", "macros": {"bright": 0.7}, "params": {"stretch": [0.4, 0.7], "drive": 0, "fold": 0}}`              | meaning (bell-like); brightness up, weight down                    |
| metallic   | `{"style": "metallic"}`                                                                                                   | meaning ("bells, bars and clang"); try `"source": ["metal", "fm"]` |
| vocal      | `{"style": "vocal", "params": {"formant": [0.6, 0.9]}}`                                                                   | meaning (vowels, vocal resonance)                                  |
| squelchy   | `{"style": "acid", "params": {"reso": [0.75, 0.95], "cutoff": [0.45, 0.65]}}`                                             | meaning (resonant low-pass); no measure moves much                 |
| evolving   | `{"style": "drone", "motion": [0.7, 1], "waves": 64}`                                                                     | movement up (0 to .47)                                             |
| rolling    | `{"style": "acid", "motion": [0.6, 0.8], "thick": 0.25, "seconds": 4, "sweeps": 4}`                                       | weak: movement 0 to .06. A groove comes from the sequencer         |
| wide       | `{"style": "stab", "thick": [0.5, 0.7], "width": 1}`                                                                      | width up (0 to .40)                                                |
| lush       | `{"style": "stab", "chord": ["min7", "min9"], "thick": [0.4, 0.6], "detune": [0.3, 0.45], "width": 0.9}`                  | width up (0 to .31), chord added                                   |

For drum hits, use `params`: dark or bright is `tone` low or high (clear on snares, barely measured
on kicks and hats), short or long is `decay`, noisy is `noise`, saturated or crushed is `drive` and
`crush` (meaning only: the measures do not track grit on hits).

`body` only adds or removes the `sub` setting, so turning it down does nothing on a sound without
sub. For less weight also raise `tilt` or the `octave`.

## Steering

- **amount**: `none` keeps the start exactly (count 1 only; use it for a preset as it is), `nudge`
  stays close, `mutate` (default) wanders within the style, `wild` draws afresh.
- **Ranges**: `[low, high]` on `macros`, `params`, `motion`, `thick`, `detune`, `width`, `wander`.
  `source` and `chord` lists are taken in turn. Anything set explicitly is not randomised.
- **lock**: params to leave as the start has them, for example `"lock": ["cutoff", "reso"]`.
- **keep** forces a character by measure: `"keep": {"brightness": [0, 0.35]}` (also `weight`,
  `richness`, `movement`, `width`, `crest`, `seconds`). Fewer sounds than asked may come out; the
  note says why. Widen `keep`, or push the settings towards it and use `wild`.
- **distinct**: the least difference between sounds of one entry. Set it to insist, `0` to allow
  near-copies (useful for subs).
- **seed**: the same set gives the same files. Change the seed for a new batch. Adding entries at
  the end, or raising a count, keeps the earlier sounds.

Measures are 0 to 1 (`crest` is peak over rms; `seconds` is length). `brightness` is the spectral
centre, `weight` the energy below 150 Hz, `richness` the harmonics (noisiness for hits).

## What suits which machine

| Ask for       | Set                               | Digitakt II                          | Tonverk                                                         |
| ------------- | --------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| Single wave   | no motion, thick or chord         | Oneshot, forward loop                | Single Player, forward loop                                     |
| Wavetable     | `motion` above 0, `waves` 4 to 64 | chain of slices for the Grid machine | Wavetable for Wavefinder, Waveswarmer                           |
| Loop or chord | `thick` above 0 or `chord`        | stereo loop, Oneshot                 | stereo loop, Single Player or Grainer (4 s or more for Grainer) |
| Multi-sample  | `"octaves": true`                 | not written                          | one file per octave with SFZ, Multi Player                      |
| Chain         | `"chain": true`                   | one sliced file of up to 64          | one file of up to 64                                            |
| Hit or kit    | `"hits": "kick"` ... `"kit"`      | Oneshot, forward                     | Single Player or a Subtrack                                     |

- `chain` holds hits and still single waves. Sounds that move or are loops are left out, and a note
  says so. `README.md` lists the chain files and how to load them.
- `octaves` with `motion` but no `thick` or `chord` holds the first wave of each sound, without
  movement. Loops keep theirs.
- `fit` shapes a wave for an effect: `folder`, `filter`, `comb`, `bank`, `sweep`, `warp`, `space`.
- Digitakt II files are 48 kHz 16-bit; Tonverk files are 48 kHz 32-bit float.

## Key and octave

Elektron numbering: **MIDI 60 is C5**. `key` plus `octave`, or `midi` (12 to 84; hits 24 to 84).
Waves with no pitch given take the preset's note, else the style's (`describe styles` lists them:
sub is low, stab, metallic and chip are C4). A `wave` or `formula` with neither is C3. A pitch named
for the set applies to every wave entry; `key` alone means octave 3, and `octave` alone means C.

- Keep C if the person will play the sound chromatically.
- Set another key to make the default trig sound in that key (chords and loops above all).
- On hits only the set's `key` carries through, and only to kick, tom, zap and perc. The set's
  `octave` does not move hits; an entry's own `key` or `octave` does.

## Tempo

The tool has **no BPM setting**. Loops are 1, 2, 4 or 8 seconds of sustained tone, not rhythms;
`sweeps` is how often the tone goes there and back per loop, not a beat. When someone gives a BPM,
tell them to set it on the device and build the rhythm there. Do not say a loop is in time.

## Their own recordings and formulas

- `"wave": "recordings/"` (a WAV file, folder or list, relative to the set file): one wave per file,
  up to 100 files. The pitch is detected; a note says when there was none. `"wavetable": true` keeps
  the recording as a moving table. With no `style` or `preset` it stays unshaped: one sound per file.
- `"formula": "sin(2pi*x + 6*m*sin(4pi*x))"`: `x` is the position in the wave, `m` the position in
  the movement (raise `motion`). `describe` lists more examples.
- Neither goes with `source`, or with each other.

## Limits and unconfirmed facts

- 200 sounds per entry, 1000 per set. A kit is 8 hits and `count` is the number of kits.
- Very large own wavetables have no link; load them from `vagverk-presets.json`.
- Not yet confirmed on hardware, so say so when it matters: which key plays a sample at its
  original pitch, whether loop points stored in a WAV are used, and how cleanly very short loops
  play.
- Every Tonverk wavetable name ends in `_wt<size>`, which sets the wave size, with a final `r` for
  no gliding (interpolation off). People may rename the rest but must keep that ending. Do not add
  `_wt` to other names. Tonverk needs at least 96 samples.

## Safety

- Write to `sounds/` (git-ignored) or a folder the person names.
- `make` refuses a folder that is not empty. `--force` replaces the files an earlier run listed in
  its `sounds.json`, including any the person has since edited. Never use it without saying so.
