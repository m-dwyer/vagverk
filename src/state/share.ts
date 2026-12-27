import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { Recipe } from '../model/recipe.ts';
import {
  MACRO_DEFAULTS,
  makeLayer,
  makeRecipe,
  PARAM_SPECS,
  parseRecipe,
} from '../model/recipe.ts';
import type { Shot, ShotKind } from '../model/shot.ts';
import { makeShot, parseShot } from '../model/shot.ts';
import type { Stack } from '../model/stack.ts';
import { NO_STACK, parseStack } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { STYLE_IDS } from '../model/styles.ts';
import type { Table } from '../model/table.ts';
import { NO_TABLE, parseTable } from '../model/table.ts';

export interface SharePayload {
  name?: string;
  style: StyleId;
  recipe: Recipe;
  table: Table;
  stack: Stack;
  shot?: Shot;
}

export const SHARE_BASE = 'https://m-dwyer.github.io/vagverk/';

const PREFIX = '1.';
const MAX_TEXT = 6000;
const MAX_INFLATED = 200_000;
const MAX_NAME = 60;

const DEFAULTS = makeRecipe();
const PARAM_DEFAULTS = Object.fromEntries(
  Object.entries(PARAM_SPECS).map(([id, spec]) => [id, spec.default]),
);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return (
    value
      .slice(0, 1000)
      .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_NAME)
      // Lone surrogates, including one left by the cut.
      .replace(/\p{Cs}/gu, '')
      .trim()
  );
}

/** The fields that differ from `base`, or undefined when none do. */
function changed(value: object, base: object): Record<string, unknown> | undefined {
  const known = base as Record<string, unknown>;
  const entries = Object.entries(value).filter(([key, field]) => field !== known[key]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function compactRecipe(recipe: Recipe): Record<string, unknown> {
  const { seed, midi, source, params, macros, layers, pins, own } = recipe;
  const layerDefaults = makeLayer();
  const last = pins.findLastIndex((pin) => pin !== null);
  // An own wave that nothing plays changes neither the sound nor its hash.
  const usesOwn = source === 'own' || layers.some((layer) => layer.source === 'own');
  return {
    ...changed({ seed, midi, source, own: usesOwn ? own : null }, DEFAULTS),
    params: changed(params, PARAM_DEFAULTS),
    macros: changed(macros, MACRO_DEFAULTS),
    layers:
      layers.length > 0 ? layers.map((layer) => changed(layer, layerDefaults) ?? {}) : undefined,
    pins: last < 0 ? undefined : pins.slice(0, last + 1),
  };
}

function expandRecipe(value: unknown): Recipe | null {
  if (!isObject(value)) return null;
  const { seed, midi, source } = DEFAULTS;
  const layers = Array.isArray(value.layers)
    ? value.layers.map((layer) => (isObject(layer) ? { source: 'sine', ...layer } : layer))
    : [];
  return parseRecipe({ seed, midi, source, ...value, layers, version: 1 });
}

function compactTable({ end, ...table }: Table): Record<string, unknown> | undefined {
  const fields = changed(table, NO_TABLE);
  return end ? { ...fields, end: compactRecipe(end) } : fields;
}

function compactShot(shot: Shot): Record<string, unknown> {
  return { ...changed(shot, makeShot({ kind: shot.kind })), kind: shot.kind };
}

function expandShot(value: unknown): Shot | null {
  if (!isObject(value)) return null;
  return parseShot({ ...makeShot({ kind: value.kind as ShotKind }), ...value, version: 1 });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Null when the sound is too big for a link. */
export function encodeShare(p: SharePayload): string | null {
  // A hit uses only its shot, and the wave when that is its body.
  const wave = !p.shot;
  const recipe = wave || p.shot?.body === 'sound' ? compactRecipe(p.recipe) : {};
  const json = strToU8(
    JSON.stringify({
      n: cleanName(p.name) || undefined,
      s: p.style === 'acid' ? undefined : p.style,
      r: recipe,
      t: wave ? compactTable(p.table) : undefined,
      k: wave ? changed(p.stack, NO_STACK) : undefined,
      h: p.shot ? compactShot(p.shot) : undefined,
    }),
  );
  if (json.length > MAX_INFLATED) return null;
  const text = PREFIX + toBase64Url(deflateSync(json, { level: 9 }));
  return text.length > MAX_TEXT ? null : text;
}

/** Reads untrusted text: null for anything that is not a sound, and never throws. */
export function decodeShare(text: string): SharePayload | null {
  if (text.length > MAX_TEXT || !text.startsWith(PREFIX)) return null;
  const body = text.slice(PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) return null;
  try {
    // A fixed output buffer stops the inflate from growing; one spare byte shows an overrun.
    const bytes = inflateSync(fromBase64Url(body), { out: new Uint8Array(MAX_INFLATED + 1) });
    if (bytes.length > MAX_INFLATED) return null;
    const data: unknown = JSON.parse(strFromU8(bytes));
    if (!isObject(data)) return null;
    const style = data.s === undefined ? 'acid' : STYLE_IDS.find((id) => id === data.s);
    const recipe = expandRecipe(data.r);
    if (!style || !recipe) return null;
    const table = isObject(data.t)
      ? parseTable({ ...data.t, end: expandRecipe(data.t.end) })
      : NO_TABLE;
    const payload: SharePayload = { style, recipe, table, stack: parseStack(data.k) };
    const name = cleanName(data.n);
    if (name) payload.name = name;
    if (data.h !== undefined) {
      const shot = expandShot(data.h);
      if (!shot) return null;
      payload.shot = shot;
    }
    return payload;
  } catch {
    return null;
  }
}

/** Null when the sound is too big for a link. */
export function shareUrl(p: SharePayload, base: string = SHARE_BASE): string | null {
  const text = encodeShare(p);
  return text === null ? null : `${base.split('#')[0]}#s=${text}`;
}
