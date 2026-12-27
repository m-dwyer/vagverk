import { parseArgs } from 'node:util';

/** Bad input, as opposed to a bug: reported in plain words with exit code 1. */
export class InputError extends Error {
  readonly problems: readonly string[];
  constructor(message: string, problems: readonly string[] = []) {
    super(message);
    this.problems = problems;
  }
}

export const COMMANDS = ['make', 'describe', 'check', 'links'] as const;
export type CommandName = (typeof COMMANDS)[number];

export interface MakeArgs {
  setFile: string | null;
  out: string | null;
  force: boolean;
  /** Flags that stand for top-level set fields, over the file's. */
  top: Record<string, unknown>;
  /** Flags that describe the one entry of a set made without a file. */
  entry: Record<string, unknown>;
}

export type Command = { json: boolean } & (
  | { command: 'help'; topic: CommandName | null }
  | ({ command: 'make' } & MakeArgs)
  | { command: 'describe'; topic: string | null }
  | { command: 'check'; folder: string }
  | { command: 'links'; path: string }
);

export const HELP: Record<CommandName | 'main', string> = {
  main: `Make sets of sounds from the command line.

Usage: vagverk <command> [--json]

  make [set.json] [flags] --out <folder>   make a folder of WAVs
  describe [topic]                         list everything a set can use
  check <folder>                           read a made folder back and test it
  links <folder | presets.json>            print each sound's name and link

Add --help to a command for its flags.`,
  make: `Usage: vagverk make [set.json] [flags] [--out <folder>]

From a set file, or from flags for one entry. The default folder is ./sounds/<name>.

  --name --target --seed --key --octave    top-level fields; override the file's
  --style --preset --count --amount        one entry, only without a set file
  --motion --thick --chord --source        --chord and --source take comma lists
  --hits <kind|kit> --formula <text> --wave <file|folder>
  --out <folder>                           where to write
  --force                                  replace what an earlier run wrote there
  --json                                   print one JSON object`,
  describe: `Usage: vagverk describe [topic] [--json]

Topics: styles, sources, params, macros, chords, fits, hits, presets, targets, set.`,
  check: `Usage: vagverk check <folder> [--json]

Reads the WAVs back and compares them with sounds.json. Exits with 1 on problems.`,
  links: `Usage: vagverk links <folder | presets.json> [--json]

Prints each sound's name and link.`,
};

const TOP_FLAGS = ['target', 'seed', 'key', 'octave'] as const;
const ENTRY_FLAGS = [
  'style',
  'preset',
  'count',
  'amount',
  'motion',
  'thick',
  'chord',
  'source',
  'hits',
  'formula',
  'wave',
] as const;
const NUMBERS = new Set(['seed', 'octave', 'count', 'motion', 'thick']);
const LISTS = new Set(['chord', 'source']);

function flagValue(name: string, text: string): unknown {
  // A value that is not a number is passed on, so that the set's own check reports it.
  if (NUMBERS.has(name)) return text.trim() !== '' && !Number.isNaN(+text) ? +text : text;
  if (LISTS.has(name) && text.includes(',')) return text.split(',').map((part) => part.trim());
  return text;
}

function parse(argv: readonly string[]) {
  const string = { type: 'string' } as const;
  const boolean = { type: 'boolean' } as const;
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        json: boolean,
        force: boolean,
        out: string,
        name: string,
        target: string,
        seed: string,
        key: string,
        octave: string,
        style: string,
        preset: string,
        count: string,
        amount: string,
        motion: string,
        thick: string,
        chord: string,
        source: string,
        hits: string,
        formula: string,
        wave: string,
      },
    });
  } catch (error) {
    throw new InputError(error instanceof Error ? error.message : String(error));
  }
}

export function parseCommand(argv: readonly string[]): Command {
  const { values, positionals } = parse(argv[0] === '--' ? argv.slice(1) : argv);
  const json = values.json === true;
  const [name, first, ...rest] = positionals;
  const command = COMMANDS.find((c) => c === name);
  if (name !== undefined && name !== 'help' && !command) {
    throw new InputError(`Unknown command "${name}". Use ${COMMANDS.join(', ')}.`);
  }
  if (values.help || !command) {
    const topic = command ?? COMMANDS.find((c) => c === first) ?? null;
    return { command: 'help', topic, json };
  }
  if (rest.length > 0) throw new InputError(`Unexpected "${rest[0]}".`);

  if (command !== 'make') {
    const extra = Object.keys(values).find((key) => key !== 'json' && key !== 'help');
    if (extra) throw new InputError(`"${command}" does not take --${extra}.`);
  }
  if (command === 'describe') return { command, topic: first ?? null, json };
  if (command === 'check' || command === 'links') {
    if (first === undefined) throw new InputError(`"${command}" needs a path. Add --help.`);
    return command === 'check' ? { command, folder: first, json } : { command, path: first, json };
  }

  const collect = (names: readonly (typeof TOP_FLAGS | typeof ENTRY_FLAGS)[number][]) => {
    const out: Record<string, unknown> = {};
    for (const flag of names) {
      const text = values[flag];
      if (text !== undefined) out[flag] = flagValue(flag, text);
    }
    return out;
  };
  const top = collect(TOP_FLAGS);
  const entry = collect(ENTRY_FLAGS);
  if (values.name !== undefined) {
    top.name = values.name;
    if (first === undefined) entry.name = values.name;
  }
  if (first !== undefined && Object.keys(entry).length > 0) {
    throw new InputError(
      `--${Object.keys(entry)[0]} describes a set made from flags. Leave it out, or drop the file.`,
    );
  }
  return {
    command,
    setFile: first ?? null,
    out: values.out ?? null,
    force: values.force === true,
    top,
    entry,
    json,
  };
}
