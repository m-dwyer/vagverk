import { describe, expect, it } from 'vitest';
import type { Formula } from '../src/model/formula.ts';
import { FORMULA_EXAMPLES, formulaCycles, parseFormula } from '../src/model/formula.ts';

function parsed(text: string): Formula {
  const result = parseFormula(text);
  if (!result.ok) throw new Error(`${text}: ${result.message}`);
  return result.formula;
}

// added to x so that constant expressions are not rejected as silence
const value = (text: string, x = 0): number => parsed(`(${text}) + x`).evaluate(x, 0) - x;

function failure(text: string): [string, number] {
  const result = parseFormula(text);
  if (result.ok) throw new Error(`${text} parsed`);
  return [result.message, result.at];
}

describe('formula grammar', () => {
  it('follows precedence and associativity', () => {
    expect(value('1 + 2 * 3')).toBe(7);
    expect(value('(1 + 2) * 3')).toBe(9);
    expect(value('10 - 4 - 3')).toBe(3);
    expect(value('8 / 4 / 2')).toBe(1);
    expect(value('2 ^ 3 ^ 2')).toBe(512);
    expect(value('2 * 3 ^ 2')).toBe(18);
    expect(value('-3 ^ 2')).toBe(-9);
    expect(value('2 ^ -1')).toBe(0.5);
    expect(value('--3')).toBe(3);
    expect(value('-1 % 4')).toBe(3);
  });

  it('multiplies a number by a following name or bracket', () => {
    expect(value('2pi')).toBeCloseTo(2 * Math.PI);
    expect(value('3(x+1)', 0.5)).toBeCloseTo(4.5);
    expect(value('2x^2', 0.5)).toBeCloseTo(0.5);
    expect(value('1/2pi')).toBeCloseTo(Math.PI / 2);
  });

  it('has every function', () => {
    const cases: [string, number][] = [
      ['sin(1)', Math.sin(1)],
      ['cos(1)', Math.cos(1)],
      ['tan(1)', Math.tan(1)],
      ['tanh(1)', Math.tanh(1)],
      ['abs(-2)', 2],
      ['sqrt(9)', 3],
      ['exp(1)', Math.E],
      ['log(exp(2))', 2],
      ['floor(1.7)', 1],
      ['round(1.7)', 2],
      ['sign(-4)', -1],
      ['min(1, 2)', 1],
      ['max(1, 2)', 2],
      ['pow(2, 10)', 1024],
      ['mod(-1, 3)', 2],
      ['clamp(5, -1, 1)', 1],
      ['saw(0.75)', 0.5],
      ['saw(1.25)', -0.5],
      ['tri(0.25)', 1],
      ['tri(0.75)', -1],
      ['sq(0.25)', 1],
      ['sq(0.75)', -1],
      ['sq(0.25, 0.2)', -1],
    ];
    for (const [text, expected] of cases) expect(value(text), text).toBeCloseTo(expected);
    expect(value('noise(3)')).toBe(value('noise(3.9)'));
    expect(value('noise(3)')).not.toBe(value('noise(4)'));
    expect(Math.abs(value('noise(7)'))).toBeLessThanOrEqual(1);
  });

  it('gives plain errors with their position', () => {
    expect(failure('1 + foo')).toEqual(['Unknown name "foo".', 4]);
    expect(failure('sin(x')).toEqual(['Missing a closing bracket.', 5]);
    expect(failure('x # 1')).toEqual(['Unexpected "#".', 2]);
    expect(failure('x x')).toEqual(['Unexpected "x".', 2]);
    expect(failure('x)')).toEqual(['Unexpected ")".', 1]);
    expect(failure('(x x')).toEqual(['Unexpected "x".', 3]);
    expect(failure('* x')).toEqual(['Unexpected "*".', 0]);
    expect(failure('x +')).toEqual(['Something is missing at the end.', 3]);
    expect(failure('sin x')).toEqual(['"sin" needs brackets.', 0]);
    expect(failure('sin(x, 1)')).toEqual(['"sin" takes 1 value.', 0]);
    expect(failure('min(x)')).toEqual(['"min" takes 2 values.', 0]);
    expect(failure('sq(x, 1, 2)')).toEqual(['"sq" takes 1 or 2 values.', 0]);
    expect(failure('')).toEqual(['Type a formula.', 0]);
    expect(failure('   ')).toEqual(['Type a formula.', 0]);
  });

  it('limits length, nodes and depth', () => {
    expect(failure('x'.repeat(201))).toEqual(['Too long. The limit is 200 characters.', 200]);
    expect(parseFormula(`${'x+'.repeat(49)}x`).ok).toBe(true);
    expect(failure(`${'x+'.repeat(60)}x`)[0]).toBe('Too complex.');
    expect(parseFormula(`${'('.repeat(63)}x${')'.repeat(63)}`).ok).toBe(true);
    expect(failure(`${'('.repeat(70)}x${')'.repeat(70)}`)).toEqual(['Nested too deeply.', 64]);
    expect(failure(`${'-'.repeat(70)}x`)[0]).toBe('Nested too deeply.');
  });

  it('refuses hostile input plainly', () => {
    for (const text of ['constructor', '__proto__', 'toString', 'valueOf(x)', 'x.constructor']) {
      expect(parseFormula(text).ok, text).toBe(false);
    }
    expect(failure('9'.repeat(200))[0]).toBe('This makes silence.');
    expect(parseFormula(`x * ${'9'.repeat(190)}`).ok).toBe(true);
  });
});

describe('formula cycles', () => {
  it('makes one cycle, or 32 that differ when it moves', () => {
    const still = parsed('sin(2pi*x)');
    expect(still.moving).toBe(false);
    expect(formulaCycles(still)).toHaveLength(1);
    const moving = parsed('sin(2pi*x) + m * sin(4pi*x)');
    expect(moving.moving).toBe(true);
    const cycles = formulaCycles(moving)!;
    expect(cycles).toHaveLength(32);
    expect(cycles[0]).not.toEqual(cycles[31]);
  });

  it('gives a silent moment the shape of the nearest sounding cycle', () => {
    const fading = formulaCycles(parsed('m*sin(2pi*x)'))!;
    expect(fading).toHaveLength(32);
    expect(fading[0]).toEqual(fading[1]);
    expect(fading[1]).not.toEqual(fading[2]);
    const crossing = formulaCycles(parsed('(m-0.5)*saw(x)'))!;
    expect(crossing).toHaveLength(32);
    for (const cycle of crossing) expect(cycle.some((v) => v !== 0)).toBe(true);
  });

  it('rejects silence and counts non-finite samples as 0', () => {
    for (const text of ['0', '1', 'x - x', '1 / 0', 'sqrt(-1)']) {
      expect(failure(text), text).toEqual(['This makes silence.', 0]);
    }
    const [cycle] = formulaCycles(parsed('1 / x'))!;
    expect(cycle![0]).toBe(0);
    expect(cycle!.every(Number.isFinite)).toBe(true);
  });

  it('parses every example into sound', () => {
    for (const { label, text } of FORMULA_EXAMPLES) {
      const formula = parsed(text);
      expect(formula.moving, label).toBe(/\dm\b|\bm\b/.test(text));
      const cycles = formulaCycles(formula)!;
      expect(cycles, label).toHaveLength(formula.moving ? 32 : 1);
      if (formula.moving) expect(cycles[0], label).not.toEqual(cycles[31]);
    }
  });
});
