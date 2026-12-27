import { shapeWord } from '../export/naming.ts';
import type { LockId, Recipe } from '../model/recipe.ts';
import { hashRecipe, parseLocks, parseRecipe } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { parseShot } from '../model/shot.ts';
import type { Stack } from '../model/stack.ts';
import { parseStack } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { STYLE_IDS } from '../model/styles.ts';
import type { Table } from '../model/table.ts';
import { parseTable } from '../model/table.ts';

export interface UserPreset {
  id: string;
  name: string;
  tags: readonly string[];
  favourite: boolean;
  createdAt: number;
  style: StyleId;
  recipe: Recipe;
  locks: readonly LockId[];
  table: Table;
  stack: Stack;
  shot: Shot | null;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PRESETS_KEY = 'vagverk.presets.v1';
export const SESSION_KEY = 'vagverk.session.v1';

const MAX_NAME = 60;
const MAX_TAGS = 8;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePreset(value: unknown): UserPreset | null {
  if (!isObject(value)) return null;
  const { id, name, tags, favourite, createdAt, style } = value;
  if (typeof id !== 'string' || id === '' || typeof name !== 'string') return null;
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) return null;
  if (typeof favourite !== 'boolean') return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  const styleId = STYLE_IDS.find((s) => s === style);
  const recipe = parseRecipe(value.recipe);
  const trimmed = name.trim().slice(0, MAX_NAME);
  if (!styleId || !recipe || trimmed === '') return null;
  const locks = parseLocks(value.locks);
  const table = parseTable(value.table);
  const stack = parseStack(value.stack);
  const shot = parseShot(value.shot);
  return {
    id,
    name: trimmed,
    tags,
    favourite,
    createdAt,
    style: styleId,
    recipe,
    locks,
    table,
    stack,
    shot,
  };
}

export function parsePresets(json: string): UserPreset[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  if (!isObject(data) || data.app !== 'vagverk' || data.version !== 1) return [];
  if (!Array.isArray(data.presets)) return [];
  return data.presets.map(parsePreset).filter((preset) => preset !== null);
}

export function serialisePresets(presets: readonly UserPreset[]): string {
  return JSON.stringify({ app: 'vagverk', version: 1, presets }, null, 2);
}

export function loadPresets(store: KeyValueStore): UserPreset[] {
  const json = store.getItem(PRESETS_KEY);
  return json === null ? [] : parsePresets(json);
}

export function savePresets(store: KeyValueStore, presets: readonly UserPreset[]): boolean {
  try {
    store.setItem(PRESETS_KEY, serialisePresets(presets));
    return true;
  } catch {
    return false;
  }
}

export function mergePresets(
  existing: readonly UserPreset[],
  incoming: readonly UserPreset[],
): UserPreset[] {
  const byId = new Map(incoming.map((preset) => [preset.id, preset]));
  const known = new Set(existing.map((preset) => preset.id));
  const added = [...byId.values()].filter((preset) => !known.has(preset.id));
  return [...added, ...existing.map((preset) => byId.get(preset.id) ?? preset)];
}

export function parseTags(text: string): string[] {
  const tags = text
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag !== '');
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

export function defaultPresetName(recipe: Recipe): string {
  const source = recipe.source.charAt(0).toUpperCase() + recipe.source.slice(1);
  return `${source} ${shapeWord(recipe)} ${hashRecipe(recipe)}`;
}
