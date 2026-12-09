import { describe, expect, it } from 'vitest';
import { type KeyValueStorage, loadPreferences, savePreferences } from './preferences';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('preferences', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadPreferences(memoryStorage())).toEqual({ lastWorldId: null });
  });

  it('round-trips the last world', () => {
    const storage = memoryStorage();
    savePreferences({ lastWorldId: 'futuristic' }, storage);
    expect(loadPreferences(storage).lastWorldId).toBe('futuristic');
  });

  it('ignores corrupt or unknown data', () => {
    expect(loadPreferences(memoryStorage({ 'human-internet:preferences:v1': '{not json' })).lastWorldId).toBeNull();
    expect(
      loadPreferences(memoryStorage({ 'human-internet:preferences:v1': '{"lastWorldId":"atlantis"}' })).lastWorldId,
    ).toBeNull();
  });

  it('works without storage', () => {
    expect(loadPreferences(null)).toEqual({ lastWorldId: null });
    expect(savePreferences({ lastWorldId: 'modern' }, null).lastWorldId).toBe('modern');
  });
});
