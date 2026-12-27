import { CYCLE_POINTS, MAX_CYCLES } from '../dsp/cycles.ts';
import { createRng } from '../dsp/rng.ts';

export interface Formula {
  readonly moving: boolean;
  evaluate(x: number, m: number): number;
}

type Node = (x: number, m: number) => number;

interface Token {
  kind: 'number' | 'name' | 'symbol' | 'end';
  text: string;
  at: number;
}

interface Func {
  min: number;
  max: number;
  apply: (args: Node[]) => Node;
}

const MAX_LENGTH = 200;
const MAX_NODES = 100;
const MAX_DEPTH = 64;
// keeps the sums made over a whole cycle finite
const MAX_VALUE = 1e100;
const SILENCE = 'This makes silence.';

const frac = (p: number): number => p - Math.floor(p);
// takes the sign of the divisor, so negative phases wrap forwards
const mod = (a: number, b: number): number => a - b * Math.floor(a / b);

function noise(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return createRng(Math.floor(n))() * 2 - 1;
}

function unary(f: (a: number) => number): Func {
  return {
    min: 1,
    max: 1,
    apply:
      ([a]) =>
      (x, m) =>
        f(a!(x, m)),
  };
}

function binary(f: (a: number, b: number) => number): Func {
  return {
    min: 2,
    max: 2,
    apply:
      ([a, b]) =>
      (x, m) =>
        f(a!(x, m), b!(x, m)),
  };
}

const FUNCTIONS = new Map<string, Func>([
  ['sin', unary(Math.sin)],
  ['cos', unary(Math.cos)],
  ['tan', unary(Math.tan)],
  ['tanh', unary(Math.tanh)],
  ['abs', unary(Math.abs)],
  ['sqrt', unary(Math.sqrt)],
  ['exp', unary(Math.exp)],
  ['log', unary(Math.log)],
  ['floor', unary(Math.floor)],
  ['round', unary(Math.round)],
  ['sign', unary(Math.sign)],
  ['min', binary(Math.min)],
  ['max', binary(Math.max)],
  ['pow', binary((a, b) => a ** b)],
  ['mod', binary(mod)],
  [
    'clamp',
    {
      min: 3,
      max: 3,
      apply:
        ([v, low, high]) =>
        (x, m) =>
          Math.min(Math.max(v!(x, m), low!(x, m)), high!(x, m)),
    },
  ],
  ['saw', unary((p) => 2 * frac(p) - 1)],
  ['tri', unary((p) => 1 - 4 * Math.abs(frac(p + 0.25) - 0.5))],
  [
    'sq',
    {
      min: 1,
      max: 2,
      apply:
        ([p, width]) =>
        (x, m) =>
          frac(p!(x, m)) < (width ? width(x, m) : 0.5) ? 1 : -1,
    },
  ],
  ['noise', unary(noise)],
]);

class FormulaError extends Error {
  readonly at: number;
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}

function tokenize(text: string): Token[] {
  const pattern = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([A-Za-z_]\w*)|([-+*/%^(),])|(\S))/y;
  const tokens: Token[] = [];
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const [, number, name, symbol, other] = match;
    const value = number ?? name ?? symbol ?? other!;
    const at = pattern.lastIndex - value.length;
    if (other !== undefined) throw new FormulaError(`Unexpected "${other}".`, at);
    const kind = number !== undefined ? 'number' : name !== undefined ? 'name' : 'symbol';
    tokens.push({ kind, text: value, at });
  }
  tokens.push({ kind: 'end', text: '', at: text.length });
  return tokens;
}

function parse(tokens: Token[]): { root: Node; moving: boolean } {
  let index = 0;
  let nodes = 0;
  let depth = 0;
  let moving = false;

  const peek = (): Token => tokens[index]!;
  const next = (): Token => tokens[index++]!;
  const is = (symbol: string): boolean => peek().kind === 'symbol' && peek().text === symbol;

  function node(made: Node, at: number): Node {
    if (++nodes > MAX_NODES) throw new FormulaError('Too complex.', at);
    return made;
  }

  function close(): void {
    if (is(')')) {
      next();
      return;
    }
    const token = peek();
    if (token.kind === 'end') throw new FormulaError('Missing a closing bracket.', token.at);
    throw new FormulaError(`Unexpected "${token.text}".`, token.at);
  }

  function expression(): Node {
    let left = term();
    while (is('+') || is('-')) {
      const op = next();
      const a = left;
      const b = term();
      left = node(
        op.text === '+' ? (x, m) => a(x, m) + b(x, m) : (x, m) => a(x, m) - b(x, m),
        op.at,
      );
    }
    return left;
  }

  function term(): Node {
    let left = factor();
    for (;;) {
      const token = peek();
      const implicit = tokens[index - 1]!.kind === 'number' && (token.kind === 'name' || is('('));
      if (!implicit && !is('*') && !is('/') && !is('%')) return left;
      const op = implicit ? '*' : next().text;
      const a = left;
      const b = factor();
      left = node(
        op === '*'
          ? (x, m) => a(x, m) * b(x, m)
          : op === '/'
            ? (x, m) => a(x, m) / b(x, m)
            : (x, m) => mod(a(x, m), b(x, m)),
        token.at,
      );
    }
  }

  // every recursion passes through here, so this is where the depth is counted
  function factor(): Node {
    if (++depth > MAX_DEPTH) throw new FormulaError('Nested too deeply.', peek().at);
    let result: Node;
    if (is('-')) {
      const at = next().at;
      const a = factor();
      result = node((x, m) => -a(x, m), at);
    } else {
      result = primary();
      if (is('^')) {
        const at = next().at;
        const a = result;
        const b = factor();
        result = node((x, m) => a(x, m) ** b(x, m), at);
      }
    }
    depth--;
    return result;
  }

  function primary(): Node {
    const token = next();
    if (token.kind === 'number') {
      const value = Number(token.text);
      return node(() => value, token.at);
    }
    if (token.kind === 'name') return named(token);
    if (token.text === '(') {
      const inner = expression();
      close();
      return inner;
    }
    if (token.kind === 'end') throw new FormulaError('Something is missing at the end.', token.at);
    throw new FormulaError(`Unexpected "${token.text}".`, token.at);
  }

  function named({ text, at }: Token): Node {
    if (text === 'x') return node((x) => x, at);
    if (text === 'm') {
      moving = true;
      return node((_, m) => m, at);
    }
    if (text === 'pi') return node(() => Math.PI, at);
    const func = FUNCTIONS.get(text);
    if (!func) throw new FormulaError(`Unknown name "${text}".`, at);
    if (!is('(')) throw new FormulaError(`"${text}" needs brackets.`, at);
    next();
    const args = [expression()];
    while (is(',')) {
      next();
      args.push(expression());
    }
    close();
    if (args.length < func.min || args.length > func.max) {
      const count = func.min === func.max ? `${func.min}` : `${func.min} or ${func.max}`;
      const noun = func.max === 1 ? 'value' : 'values';
      throw new FormulaError(`"${text}" takes ${count} ${noun}.`, at);
    }
    return node(func.apply(args), at);
  }

  if (peek().kind === 'end') throw new FormulaError('Type a formula.', 0);
  const root = expression();
  const rest = peek();
  if (rest.kind !== 'end') throw new FormulaError(`Unexpected "${rest.text}".`, rest.at);
  return { root, moving };
}

export function parseFormula(
  text: string,
): { ok: true; formula: Formula } | { ok: false; message: string; at: number } {
  if (text.length > MAX_LENGTH) {
    const message = `Too long. The limit is ${MAX_LENGTH} characters.`;
    return { ok: false, message, at: MAX_LENGTH };
  }
  try {
    const { root, moving } = parse(tokenize(text));
    const formula: Formula = { moving, evaluate: root };
    if (!formulaCycles(formula)) return { ok: false, message: SILENCE, at: 0 };
    return { ok: true, formula };
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    return { ok: false, message: error.message, at: error.at };
  }
}

export function formulaCycles(formula: Formula): Float64Array[] | null {
  const count = formula.moving ? MAX_CYCLES : 1;
  const cycles: (Float64Array | null)[] = [];
  for (let c = 0; c < count; c++) {
    const m = count > 1 ? c / (count - 1) : 0;
    const cycle = new Float64Array(CYCLE_POINTS);
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < CYCLE_POINTS; i++) {
      const value = formula.evaluate(i / CYCLE_POINTS, m);
      const v = Number.isFinite(value) ? Math.min(MAX_VALUE, Math.max(-MAX_VALUE, value)) : 0;
      cycle[i] = v;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    // a flat cycle is silent once its DC is removed
    const flat = !(high - low > 1e-9 * Math.max(Math.abs(low), Math.abs(high)));
    cycles.push(flat ? null : cycle);
  }
  if (cycles.every((cycle) => cycle === null)) return null;
  // every wave is brought to the same level later, so a silent moment only needs a shape
  return cycles.map((cycle, c) => {
    let near = cycle;
    for (let d = 1; !near; d++) near = cycles[c + d] ?? cycles[c - d] ?? null;
    return near;
  });
}

export const FORMULA_EXAMPLES: readonly { label: string; text: string }[] = [
  { label: 'Two sines', text: 'sin(2pi*x) + 0.5 * sin(6pi*x)' },
  { label: 'Bent saw', text: 'saw(x^2)' },
  { label: 'Moving FM', text: 'sin(2pi*x + 6m * sin(4pi*x))' },
  { label: 'Moving pulse', text: 'sq(x, 0.5 - 0.45m)' },
  { label: 'Steps', text: 'round(4 * sin(2pi*x)) / 4' },
  { label: 'Broken triangle', text: 'tri(x) * sign(sin(14pi*x))' },
];
