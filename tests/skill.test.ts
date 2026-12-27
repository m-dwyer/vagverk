import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeSet } from '../src/batch/make.ts';
import { parseSet } from '../src/batch/set.ts';
import { SHOT_KINDS } from '../src/model/shot.ts';

const SKILL = new URL('../.claude/skills/vagverk-sounds/', import.meta.url);
const guide = readFileSync(new URL('SKILL.md', SKILL), 'utf8');

function parsed(json: unknown) {
  const result = parseSet(json);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.set;
}

describe('the sounds skill', () => {
  const examples = readdirSync(new URL('examples/', SKILL)).filter((f) => f.endsWith('.json'));

  it('has its four examples', () => {
    expect(examples.sort()).toEqual([
      'drum-kits.json',
      'dub-chords.json',
      'tonverk-wavetables.json',
      'warehouse-techno.json',
    ]);
  });

  it.each(examples)('makes every sound %s asks for', (file) => {
    const set = parsed(JSON.parse(readFileSync(new URL(`examples/${file}`, SKILL), 'utf8')));
    const wanted = set.sounds.reduce(
      (sum, entry) =>
        sum +
        (entry.count ?? 1) * ('hits' in entry && entry.hits === 'kit' ? SHOT_KINDS.length : 1),
      0,
    );
    expect(makeSet(set).made).toHaveLength(wanted);
  });

  it('shows whole sets that parse', () => {
    const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)]
      .map((m) => JSON.parse(m[1]!) as Record<string, unknown>)
      .filter((json) => 'sounds' in json);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) parsed(block);
  });

  // The parser rejects any style, source, param, macro or chord that the code does not have.
  it('names only real settings in the vocabulary table', () => {
    const table = guide.split('## Words to settings')[1]!.split('\n## ')[0]!;
    const rows = table.split('\n').filter((line) => line.startsWith('|'));
    const settings = rows.slice(2).map((row) => /`(\{.*\})`/.exec(row)?.[1]);
    expect(settings.length).toBeGreaterThan(10);
    for (const text of settings) parsed({ sounds: [JSON.parse(text!)] });
  });

  it('names only real fits and hit kinds', () => {
    const fits = /`fit` shapes a wave for an effect:([^.]*)\./.exec(guide)?.[1];
    const names = [...(fits ?? '').matchAll(/`(\w+)`/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const fit of names) parsed({ sounds: [{ fit }] });
    const kinds = [...guide.matchAll(/"hits": "(\w+)"/g)].map((m) => m[1]);
    expect(kinds.length).toBeGreaterThan(0);
    for (const hits of kinds) parsed({ sounds: [{ hits }] });
  });
});
