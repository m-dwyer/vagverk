export const TIPS = {
  // Header
  'mode-instant': 'A few main controls. Start here. Press M to switch.',
  'mode-deep': 'All the controls for the sound. Press M to switch.',
  'mode-hits': 'Make drums and other short sounds.',
  undo: 'Go back one step (⌘Z).',
  redo: 'Go forward one step (⇧⌘Z).',
  presets: 'Open your saved sounds and the built-in sounds.',
  'save-preset': 'Save this sound in your browser (⌘S).',
  help: 'Turn this on, then tap a control to see what it does.',
  'new-sound': 'Start again from a plain wave. Undo brings your sound back.',
  'kind-single': 'Make one wave that repeats.',
  'kind-wavetable': 'Make up to 64 waves that change from start to end.',
  'kind-loop': 'Make a longer sound with more voices or notes.',
  look: 'Change the colours and style of this page.',
  'look-soft': 'Round corners and quiet lines.',
  'look-faceplate': 'Looks like the front of a device.',
  'look-mono': 'Simple lines and one letter width.',

  // Display and loop bar
  'view-table': 'Show all the waves, one behind the other.',
  'view-wave': 'Show one wave.',
  'view-loop': 'Show the full loop.',
  'edit-start': 'The controls change how the sound starts.',
  'edit-end': 'The controls change how the sound ends.',
  position: 'Hold one wave, from the first to the last. This turns Scan off.',
  'scan-off': 'Hold one wave. Position chooses which one.',
  'scan-slow': 'Move slowly through the waves and back.',
  'scan-fast': 'Move quickly through the waves and back.',
  chord: 'Add more notes to make a chord.',
  length: 'How long the loop is before it repeats.',
  sweeps: 'How many times the sound moves to its end and back in one loop.',

  // Styles
  'style-acid': 'Sharp, bright sounds for acid lines.',
  'style-sub': 'Deep, simple bass.',
  'style-stab': 'Bright, full sounds for short chords.',
  'style-drone': 'Thick, uneven sounds for long notes.',
  'style-metallic': 'Bells, metal bars and other hard sounds.',
  'style-vocal': 'Sounds like a voice.',
  'style-chip': 'Rough sounds like an old games console.',
  'style-industrial': 'Loud, rough and distorted sounds.',

  // Main controls
  bright: 'Left makes the sound darker. Right makes it brighter.',
  dirt: 'Makes the sound rougher. High settings add more distortion.',
  body: 'Left makes the bass weaker. Right makes it stronger.',
  twist: 'Changes the character of the base wave. The result is different for each wave.',
  motion: 'How much the sound changes from start to end.',
  thick: 'How loud and wide the extra copies of the sound are.',

  // Randomise
  randomise: 'Change the sound at random (R).',
  variations: 'Make 12 different versions of this sound (V).',
  nudge: 'Make very small changes.',
  mutate: 'Make medium changes. The base wave can also change.',
  wild: 'Make a new sound in the same style.',
  'keep-wave': 'Randomise does not change the base wave.',
  'clear-locks': 'Let Randomise change all settings again.',
  'fit-effect': 'Change the sound so that it works well with this effect on your device.',

  // Base waves
  'source-sine': 'The simplest wave. Smooth and pure.',
  'source-triangle': 'Soft, but a little brighter than a sine.',
  'source-saw': 'Bright and full. Good for bass and chords.',
  'source-pulse': 'Hollow and strong.',
  'source-organ': 'A mix of a few pure tones, like an organ.',
  'source-fm': 'One wave changes the pitch of another. Good for bells and hard bass.',
  'source-sync': 'A saw that starts again early. Sharp and cutting.',
  'source-resonant': 'A wave with a strong ringing tone.',
  'source-vowel': 'Sounds like a voice: A, E, I, O or U.',
  'source-metal': 'Uneven tones, like metal when you hit it.',
  'source-noise': 'A rough wave with random tones.',
  'source-chip': 'A wave made of steps, like an old games console.',
  'source-own': 'Draw a wave, write a formula or use your own audio.',

  // Your own wave
  'own-draw': 'Draw one wave by hand.',
  'own-formula': 'Make a wave from a formula.',
  'own-import': 'Make a wave from an audio file.',
  'formula-text': 'Write the shape of the wave as a formula. x goes from 0 to 1.',
  'formula-examples': 'Put a ready-made formula in the box.',
  'choose-file': 'Choose an audio file from your computer.',
  'draw-pad': 'Drag across the pad to draw your own wave.',
  'draw-smooth': 'Make the line smoother.',
  'draw-reverse': 'Play the wave backwards.',
  'draw-flip': 'Turn the wave upside down.',
  'draw-current': 'Copy the current sound into the pad. This resets the other settings.',
  'draw-clear': 'Start again with a sine wave.',
  'own-range-from': 'Where the part that you use starts.',
  'own-range-to': 'Where the part that you use ends.',
  'own-note': 'The note in your audio. Change it if the wave looks wrong.',
  'own-single': 'Take one wave from the audio.',
  'own-table': 'Take 32 waves from the audio, so that the sound can move.',

  // Export
  key: 'The note of the exported sound.',
  octave: 'How high or low the note is. Elektron devices call middle C "C5".',
  'export-digitakt2': 'Make files for the Digitakt II.',
  'export-tonverk': 'Make files for the Tonverk.',
  'export-both': 'Make files for both devices, in one ZIP file.',
  'export-custom': 'Choose the file settings yourself.',
  'copy-link': 'Copy a link that opens this sound.',
  'sample-rate': 'How many times each second the sound is stored. Both devices use 48 kHz.',
  'bit-depth': 'How exactly the level is stored. More bits make less noise and larger files.',
  channels: 'Mono is one channel. Stereo is left and right.',
  level:
    'Matched makes all your sounds equally loud. The other choice makes each file as loud as possible.',
  'loop-points': 'Store the start and end of the loop in the file. Some devices ignore them.',
  export: 'Save the sound as a file on your computer.',
  'octave-set': 'Make one file for each octave, for the Tonverk Multi Player.',
  'wave-size': 'How many samples each wave has. More samples keep more high tones.',
  stepped: 'Jump from wave to wave. When this is off, the sound moves smoothly.',

  // Effects preview
  'fx-on': 'Hear the sound with an effect. The exported file does not change.',
  'fx-cutoff': 'Removes tones above this frequency.',
  'fx-reso': 'Makes the tones near the low-pass frequency louder.',
  'fx-effect': 'Choose the effect that you hear.',
  'fx-amount': 'How strong the effect is.',

  // Variations and kits
  'more-variations': 'Make new versions. The ones that you keep stay here.',
  'export-all': 'Save these sounds as separate files in one ZIP file.',
  'export-chain':
    'Save these sounds one after the other in one file. All parts have the same length.',
  keep: 'Keep this one when you make more, and export only the ones that you keep.',
  use: 'Work with this sound.',

  // Play
  play: 'Start or stop the sound (Space).',
  volume: 'How loud you hear the sound. The exported file does not change.',
  'auto-play': 'Plays a short note when you choose a style, a preset or Randomise.',

  // Movement
  waves: 'How many waves the wavetable has. More waves make smoother movement.',
  path: 'One way stops at the end sound. There and back returns to the start sound.',
  'morph-sweep': 'Move each setting from start to end. This gives the clearest change.',
  'morph-blend': 'Fade from the start sound to the end sound.',
  curve: 'Right starts slowly and then goes faster. Left starts fast and then slows down.',
  'swap-ends': 'The start becomes the end, and the end becomes the start.',
  'copy-end': 'Make the end the same as the start. Then change only what you want to move.',
  'auto-end': 'Remove your end sound. The style chooses one for you.',

  // Stack
  voices: 'How many copies of each note you hear. Raise Thick to use this.',
  detune: 'How different the pitch of each copy is. Raise Thick to use this.',
  width: 'How far the copies spread to the left and right. Raise Thick to use this.',
  wander: 'Adds slow random changes, so that the loop sounds less static.',

  // Layers
  'layer-add': 'Add a second or third wave to the sound.',
  'layer-on': 'Turn this layer on or off.',
  'layer-wave': 'The wave that this layer uses.',
  'layer-mode':
    'Mix adds the layer. Ring and AM multiply the waves for metal tones. Crossfade replaces the base.',
  'layer-remove': 'Remove this layer.',
  'layer-level': 'How much of this layer you hear.',
  'layer-harmonic': 'Plays the layer higher: 2 is one octave up, 4 is two octaves up.',
  'layer-phase': 'Where in its cycle the layer starts. This changes how the waves add together.',
  ratio: 'Sets the pitch of the added tones. Small changes make very different sounds.',
  lock: 'Randomise does not change this when it is locked.',

  // Colour, for each wave
  'colour-sine': 'Adds more tones to the sine.',
  'colour-triangle': 'Moves the triangle towards a saw.',
  'colour-saw': 'Adds a second saw.',
  'colour-pulse': 'Makes the pulse narrower and thinner.',
  'colour-organ': 'Changes which organ tones are loudest.',
  'colour-fm': 'Makes the sound brighter and harder.',
  'colour-sync': 'Makes the sound sharper and higher.',
  'colour-resonant': 'Moves the ringing tone higher.',
  'colour-vowel': 'Moves through the vowels A, E, I, O and U.',
  'colour-metal': 'Makes the high metal tones louder.',
  'colour-noise': 'Makes the noise brighter.',
  'colour-chip': 'Makes the steps more random.',
  'colour-own': 'Changes your wave. With more than one wave, it moves through them.',

  // Shape
  sync: 'Starts the wave again many times in each cycle. Sharp and cutting.',
  bend: 'Makes one half of the wave faster and the other half slower.',
  asym: 'Makes the top and bottom of the wave different. The sound gets warmer.',
  drive: 'Adds soft distortion. The sound gets louder and fuller.',
  fold: 'Folds the top of the wave back down. Adds bright, metal tones.',
  clip: 'Cuts off the top of the wave. Adds hard distortion.',
  rectify: 'Turns the lower half of the wave up. The sound can jump one octave higher.',

  // Tone
  tilt: 'Left makes the high tones quieter. Right makes them louder.',
  oddEven: 'Right makes the sound hollow. Left moves it one octave up.',
  cutoff: 'Removes high tones. Move left for a darker sound.',
  reso: 'Makes the tones near the low-pass point louder. Turn down Low-pass first.',
  formant: 'Makes the sound more like a voice.',
  formantFreq: 'Moves the voice sound lower or higher. Raise Formant first.',
  comb: 'Removes tones at equal steps. The sound gets hollow, like in a pipe.',
  combSpacing: 'How far apart those steps are. Raise Comb first.',
  stretch: 'Moves the high tones up, like in a bell.',
  scatter: 'Changes the shape of the wave, but not the tone. Effects can react differently.',
  sub: 'Makes the lowest tone louder.',

  // Lo-fi
  bits: 'Uses fewer level steps. The sound gets rough and noisy.',
  rate: 'Uses fewer samples in each cycle. The sound gets hard and digital.',

  // Harmonics
  harmonics: 'Each bar is one tone in the sound. The first bar is the note that you hear.',
  'harmonics-release': 'Remove all your changes to the bars.',

  // Hits
  'kind-kick': 'A bass drum.',
  'kind-tom': 'A drum with a clear note.',
  'kind-snare': 'A short drum with noise.',
  'kind-clap': 'A hand clap.',
  'kind-hat': 'A short, bright metal sound.',
  'kind-zap': 'A tone that falls quickly, like a laser.',
  'kind-perc': 'A short, hard sound, like wood or metal.',
  'kind-noise': 'A burst of noise.',
  'shot-sweep': 'How far the pitch falls at the start. It does not change claps or hats.',
  'shot-snap': 'How fast and hard the sound starts.',
  'shot-decay': 'How long the sound is.',
  'shot-tone': 'Makes the sound brighter.',
  'shot-noise': 'How much noise the sound has.',
  'shot-drive': 'Adds distortion.',
  'shot-crush': 'Makes the sound rough and digital.',
  'body-sine': 'Use a pure tone for the drum.',
  'body-sound': 'Use the sound that you made in Instant or Deep.',
  'make-kit': 'Make a full set of drums (B).',
  'more-hits': 'Make 12 different versions of this hit (V).',
  'play-hit': 'Play the hit (Space).',
  'nudge-hit': 'Make very small changes.',
  'mutate-hit': 'Make medium changes.',
  'wild-hit': 'Make a very different hit of the same kind.',

  // Presets
  favourite: 'Mark this sound as a favourite.',
  'preset-import': 'Add sounds from a presets file.',
  'preset-export': 'Save all your presets in one file, as a backup or for another computer.',
  'preset-pack': 'Save all your presets as sound files in one ZIP file.',
  tags: 'Words that help you find the sound later.',
  'save-name': 'The name that you see in Presets.',
} as const satisfies Record<string, string>;

export type TipId = keyof typeof TIPS;
