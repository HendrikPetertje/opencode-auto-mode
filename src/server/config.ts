import { parseOptions } from '../shared/options.ts';
import { DEFAULT_ALIKE_TOOLS } from '../shared/overrides.ts';

export const NO_MODEL = 'no reviewer model: pick one in auto mode settings, or set "model" in the plugin options';

/** The plugin options, parsed. */
export function resolveOptions(raw: Record<string, unknown>) {
  const parsed = parseOptions(raw);
  // A hot reload can pair this file with an older options.ts that predates `alikeTools`.
  return {
    ...parsed,
    alikeTools: Array.isArray(parsed.alikeTools) ? parsed.alikeTools : [...DEFAULT_ALIKE_TOOLS],
    memory: parsed.memory ?? ('auto' as const),
  };
}

export type ResolvedOptions = ReturnType<typeof resolveOptions>;
