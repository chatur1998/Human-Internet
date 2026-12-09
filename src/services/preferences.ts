import type { WorldId } from '@/types/world';
import { isWorldId } from '@/worlds/registry';

/**
 * User preferences, stored locally for now. In Milestone 6 this gets a
 * Supabase-backed implementation for signed-in users behind the same API.
 */
export interface Preferences {
  lastWorldId: WorldId | null;
}

/** Minimal subset of the Web Storage API, so tests can pass an in-memory store. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const STORAGE_KEY = 'human-internet:preferences:v1';
const DEFAULTS: Preferences = { lastWorldId: null };

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    // Storage can throw in private modes or sandboxed iframes.
    return null;
  }
}

export function loadPreferences(storage: KeyValueStorage | null = defaultStorage()): Preferences {
  if (!storage) return { ...DEFAULTS };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed: unknown = JSON.parse(raw);
    const lastWorldId =
      typeof parsed === 'object' && parsed !== null && 'lastWorldId' in parsed && isWorldId(parsed.lastWorldId)
        ? parsed.lastWorldId
        : null;
    return { lastWorldId };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePreferences(
  update: Partial<Preferences>,
  storage: KeyValueStorage | null = defaultStorage(),
): Preferences {
  const next = { ...loadPreferences(storage), ...update };
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota or privacy errors: preferences are a convenience, never fatal.
  }
  return next;
}
