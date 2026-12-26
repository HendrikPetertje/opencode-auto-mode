import { isLegacyReview } from '../../shared/options.ts';
import { type GlobalSettings, globalDefaults, projectDefaults } from '../../shared/settings.ts';
import type { ResolvedOptions } from '../config.ts';
import type { ProjectState } from '../types.ts';
import { processState } from './process-state.ts';
import type { Store } from './store.ts';

/** The global settings (enabled, file yolo) and the per-project settings (reviewer model, documents, scope). */
export async function createSettings(store: Store, options: ResolvedOptions) {
  const state = processState();
  const defaults = globalDefaults(options);
  const global: GlobalSettings = (state.global ??= await store.load('global', defaults));
  // After a hot reload the shared object can come from an older copy that predates newer settings.
  for (const [key, value] of Object.entries(defaults)) {
    const stored = global as unknown as Record<string, unknown>;
    if (stored[key] === undefined) stored[key] = value;
  }
  const projects = (state.projects ??= new Map<string, ProjectState>());

  const project = async (key: string): Promise<ProjectState> => {
    let found = projects.get(key);
    if (!found) {
      const stored = await store.load<Partial<ProjectState>>(`project:${key}`, {});
      // TODO(remove after 2027-01-23): migrate the old `review: "all"` to `"auto"` (see isLegacyReview).
      const migrate = isLegacyReview(stored.settings?.review);
      if (migrate && stored.settings) stored.settings = { ...stored.settings, review: 'auto' };
      found = { settings: { ...projectDefaults(options), ...(stored.settings ?? {}) } };
      projects.set(key, found);
      if (migrate) await store.save(`project:${key}`, found);
    }
    return found;
  };

  return {
    global,
    project,
    saveGlobal: () => store.save('global', global),
    saveProject: (key: string, value: ProjectState) => store.save(`project:${key}`, value),
  };
}

export type Settings = Awaited<ReturnType<typeof createSettings>>;
