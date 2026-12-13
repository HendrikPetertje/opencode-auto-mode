import { logError } from '../../utils/log.ts';
import type { Ctx } from '../types.ts';

/** The plugin's persistent key-value storage (`ctx.storage`), with failures logged instead of thrown. */
export function createStore(ctx: Ctx) {
  const load = async <T>(key: string, fallback: T): Promise<T> => {
    try {
      const value = await ctx.storage.get(key);
      return value && typeof value === 'object' ? ({ ...fallback, ...(value as object) } as T) : fallback;
    } catch (error) {
      logError(`storage get ${key}`, error);
      return fallback;
    }
  };
  const save = (key: string, value: unknown) =>
    ctx.storage
      .set(key, JSON.parse(JSON.stringify(value)))
      .catch((error: unknown) => logError(`storage set ${key}`, error));
  return { load, save };
}

export type Store = ReturnType<typeof createStore>;
