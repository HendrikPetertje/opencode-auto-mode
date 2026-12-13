import { type GlobalSettings, globalDefaults, projectDefaults } from '../../shared/settings.ts';
import type { ResolvedOptions } from '../config.ts';
import type { ProjectState } from '../types.ts';
import { processState } from './process-state.ts';
import type { Store } from './store.ts';

/** The global settings (enabled, file yolo) and the per-project settings (reviewer model, documents, scope). */
export async function createSettings(store: Store, options: ResolvedOptions) {
  const state = processState();
  const global: GlobalSettings = (state.global ??= await store.load('global', globalDefaults(options)));
  const projects = (state.projects ??= new Map<string, ProjectState>());

  const project = async (key: string): Promise<ProjectState> => {
    let found = projects.get(key);
    if (!found) {
      const stored = await store.load<Partial<ProjectState>>(`project:${key}`, {});
      found = { settings: { ...projectDefaults(options), ...(stored.settings ?? {}) } };
      projects.set(key, found);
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
