# Vågverk

A browser app for making sounds for the Elektron Digitakt II and Tonverk: single-cycle waves, wavetables, stereo loops, chords and drum hits, exported as WAV files that are in tune and ready to load.

**[Open Vågverk in your browser](https://m-dwyer.github.io/vagverk/)**

Everything runs in the browser. There is no server, and audio you import never leaves your computer.

## Getting started

You need [mise](https://mise.jdx.dev), which installs the right Node and pnpm.

```sh
mise trust
mise install
mise run setup
mise run dev
```

Then open the address it prints, usually `http://localhost:5173`.

## Making a sound

1. Pick a **style**, or load one of the 48 factory presets. **New** starts again from a plain wave.
2. Answer **What do you want to make?**
   - **Single wave**: one steady tone.
   - **Wavetable**: a tone that changes as you move through it.
   - **Loop**: a wide sound or a chord.
3. Shape it with the sliders: **Bright**, **Dirt**, **Body** and **Twist**. A wavetable also has **Motion**. A loop has **Motion** and **Thick**.
4. Choose your device and export.

A preset or a link picks the right choice for you. On a touch screen, tap **?** and then tap any control to see what it does.

**Randomise** gives you a new idea each time. **Make 12 variations** gives you a grid to listen through: keep the ones you like and export them together. They export as what you are making: single waves, wavetables or loops. Single waves can also go into one chain.

**Copy link** copies a link that opens the sound in the app. The sound is in the link itself and nothing is uploaded.

With **Auto-play** on, choosing a style, a preset or Randomise plays a short note. Turn it off beside the volume.

After an export the app shows the file name and how to load it on your device.

There are three pages:

- **Instant**: the quick controls above.
- **Deep**: the same sound with every setting, up to three extra layers, 32 harmonics you can draw, and locks that Randomise respects. The links under the display jump to each section.
- **Hits**: kicks, toms, snares, claps, hats, zaps, percussion and noise, made from a sine or from your own sound. **Make a kit** creates one of each.

### Base waves

Twelve are built in. **Your own wave** can be drawn, typed as a formula, or taken from a recording: Vågverk finds the pitch and extracts one clean wave or a 32-wave table.

In a formula, `x` runs from 0 to 1 through the wave, and `m` from 0 to 1 through the movement:

```
sin(2pi*x + 6*m*sin(4pi*x))
```

### Motion

In a wavetable, and in a loop with Motion up, the sound travels from its start to an end sound. Vågverk picks an end that suits the style, or you can switch **Edit** to **End** and shape it with the same controls.

### Thick and chords

A loop stacks up to nine detuned voices into 1 to 8 seconds that repeat without a click. Thick sets how loud and wide the extra voices are. Add a chord for a whole stab in one sample. With Motion as well, the sound travels inside the loop.

### Shape it for, and Preview through effects

**Shape it for** adjusts a sound to suit an effect, such as the Tonverk's Filterbank or Filter Folder. **Preview through effects** lets you listen through approximate effects. They are never part of an export.

## What it exports

| Sound       | Digitakt II                                   | Tonverk                                                |
| ----------- | --------------------------------------------- | ------------------------------------------------------ |
| Single wave | Oneshot, forward loop                         | Single Player, forward loop                            |
| Wavetable   | Chain of up to 64 slices for the Grid machine | Wavetable for Wavefinder and Waveswarmer               |
| Loop        | Stereo loop for Oneshot                       | Stereo loop for Single Player or Grainer               |
| Octave set  | –                                             | One file per octave with an SFZ file, for Multi Player |
| Hit or kit  | Separate files, or one file of equal slices   | Separate files, or one file of equal slices            |

Digitakt II files are 48 kHz, 16-bit. Tonverk files are 48 kHz, 32-bit float. **Custom** offers 44.1 to 96 kHz, 16-bit, 24-bit or 32-bit float, mono or stereo (hits are always mono). The app shows the setup steps for the device you choose.

## File names

For example `C3-m36_saw-fold_sc_7F3A.wav`:

- `C3-m36`: the note in Elektron numbering, where MIDI 60 is C5, and its MIDI number
- `saw-fold`: the base wave and its strongest shaping. Loops with a chord show the chord instead of the shaping, and hits show the kind and character, such as `kick-hard`
- `sc`: the kind of file
- `7F3A`: an ID computed from the whole sound, so different sounds get different names

| Code   | Kind                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `sc`   | Single cycle                                                                                                                          |
| `ch64` | Chain of 64 slices                                                                                                                    |
| `tbl`  | Wavetable. It has no note, because the machine sets the pitch. The name always ends in `_wt` and the wave size, for example `_wt2048` |
| `lp`   | Loop                                                                                                                                  |
| `oct`  | Octave set                                                                                                                            |
| `hit`  | Drum hit                                                                                                                              |

An `r` after the wave size, as in `_wt512r`, turns off gliding between waves. You may rename the rest of a wavetable file, but keep this ending: the Tonverk needs it.

Files that hold several notes or sounds are named differently: octave sets start with the note letter only (`C_saw-fold_oct_7F3A`), and mixed chains and kits have `mix` or `kit` in place of the wave (`C3-m36_mix_ch8_7F3A`, `kit_ch8_7F3A`).

## Make many sounds at once

`mise run sounds` makes a folder of sounds from the command line. For example, eight stabs in A:

```sh
mise run sounds -- make --style stab --count 8 --key A --out sounds/stabs
```

For more than one kind of sound, write a set file. Save this as `sounds/night.json`:

```json
{
  "name": "Night shift",
  "key": "F",
  "sounds": [
    { "name": "Stab", "count": 8, "style": "stab" },
    { "name": "Drone", "count": 4, "style": "drone", "motion": 0.8 },
    { "name": "Kit", "hits": "kit" }
  ]
}
```

Then make it:

```sh
mise run sounds -- make sounds/night.json --out sounds/night
```

The output folder holds:

- WAVs for each device (both, unless you set a `target`)
- a `README.md` with listening links
- `sounds.json`, which describes each sound
- `vagverk-presets.json`, which you can import in Presets

`mise run sounds -- describe` lists everything a set can use.

`mise run sounds -- check sounds/night` reads the WAVs back and tests them.

The same set always gives the same files.

### With an AI agent

Open the repo in an agent such as Claude Code and describe the sounds in words. The skill in `.claude/skills/vagverk-sounds` tells the agent how to make them. For example:

> Make me some dark stabs in F and a drum kit for the Digitakt II.

The agent can measure the sounds but cannot hear them, so listen before you use them.

## Shortcuts

| Key                       | Action                            |
| ------------------------- | --------------------------------- |
| Space                     | Play or stop (on Hits, play once) |
| A W S E D F T G Y H U J K | Play notes                        |
| R                         | Randomise                         |
| V                         | Make 12 variations                |
| B                         | Make a kit (Hits)                 |
| M                         | Switch between Instant and Deep   |
| ⌘Z, ⇧⌘Z                   | Undo, redo                        |
| ⌘S                        | Save preset                       |

Use Ctrl instead of ⌘ on Windows and Linux. After a click or tap, Space plays or stops. After Tab or an arrow key, Space presses the focused control.

Double-click one of the main sliders, or a setting in Deep, to reset it. The **Look** menu has six colours and three styles.

## Not confirmed on hardware yet

The formats follow the Digitakt II (OS 1.17) and Tonverk (OS 1.5.2) manuals, but these points come from forum reports or are not documented:

- which key plays a sample at its original pitch
- how cleanly very short loops play
- whether loop points stored in a WAV file are used

`mise run hardware-test` writes a set of test files and a checklist to `hardware-test/` for checking them.

## Development

- `mise run check`: lint, types and tests
- `mise run build`: production build in `dist/`
- `mise run sounds`: make many sounds from the command line (`cli/` and `src/batch/`)
- `mise run hardware-test`: the hardware test files
- `mise run e2e`: browser tests, after `mise run e2e-setup` once

Every push to main is checked and published to GitHub Pages.

`CLAUDE.md` describes the code layout and rules.

Vågverk is an independent project and is not affiliated with Elektron.
