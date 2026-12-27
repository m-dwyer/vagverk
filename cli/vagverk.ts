import type { Command } from './args.ts';
import { HELP, InputError, parseCommand } from './args.ts';
import { checkSounds, soundLinks } from './check.ts';
import { describeData, describeText } from './describe.ts';
import { makeFolder } from './write.ts';

function print(text: string): void {
  process.stdout.write(`${text}\n`);
}

function warn(text: string): void {
  process.stderr.write(`${text}\n`);
}

function run(command: Command): number {
  const cwd = process.cwd();
  const { json } = command;
  const out = (data: object, lines: () => string[]) => {
    print(json ? JSON.stringify(data) : lines().join('\n'));
  };
  switch (command.command) {
    case 'help': {
      const help = HELP[command.topic ?? 'main'];
      out({ help }, () => [help]);
      return 0;
    }
    case 'make': {
      const report = makeFolder(command, { cwd, progress: warn });
      out({ ok: true, ...report }, () => [
        `Made ${report.sounds} sounds (${report.files} files) in ${report.out}`,
        ...report.notes.map((note) => `${note.entry}: ${note.message}`),
      ]);
      return 0;
    }
    case 'describe': {
      if (json) print(JSON.stringify(describeData(command.topic)));
      else print(describeText(command.topic));
      return 0;
    }
    case 'check': {
      const report = checkSounds(command.folder, cwd);
      const ok = report.problems.length === 0;
      out({ ok, ...report }, () =>
        ok
          ? [`${report.files} files in ${report.folder}: all good.`]
          : report.problems.map((p) => `${p.file}: ${p.message}`),
      );
      return ok ? 0 : 1;
    }
    case 'links': {
      const links = soundLinks(command.path, cwd);
      out({ ok: true, links }, () =>
        links.map(({ name, link }) => `${name}\t${link ?? 'too big for a link'}`),
      );
      return 0;
    }
  }
}

function main(argv: readonly string[]): number {
  try {
    return run(parseCommand(argv));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    // File system refusals are the caller's to fix; anything else is a bug.
    const expected = error instanceof InputError || (error instanceof Error && 'syscall' in error);
    const message = error instanceof Error ? error.message : String(error);
    const problems = error instanceof InputError ? error.problems : [];
    warn(
      expected
        ? [message, ...problems].join('\n')
        : `Something went wrong inside the tool${code ? ` (${code})` : ''}: ${(error as Error).stack ?? message}`,
    );
    if (argv.includes('--json')) print(JSON.stringify({ ok: false, error: message, problems }));
    return expected ? 1 : 2;
  }
}

process.exitCode = main(process.argv.slice(2));
