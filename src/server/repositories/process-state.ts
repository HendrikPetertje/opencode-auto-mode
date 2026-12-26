import type { CostTotal } from '../../shared/cost.ts';
import type { CallRecord } from '../../shared/records.ts';
import type { GlobalSettings } from '../../shared/settings.ts';
import type { Guard } from '../guard.ts';
import type { ProjectState, SessionState } from '../types.ts';

/**
 * The server runs one copy of this plugin per location (home directory, each project) and a new
 * copy on every hot reload. Hooks run in the session's copy while the TUI's RPC can land in another,
 * so all mutable state lives in one object per process that every copy shares.
 */
export interface ProcessState {
  global?: GlobalSettings;
  projects?: Map<string, ProjectState>;
  sessions?: Map<string, SessionState>;
  approvedExact?: Map<string, Set<string>>;
  refused?: Map<string, Map<string, string | undefined>>;
  denials?: Map<string, { consecutive: number; total: number }>;
  records?: Map<string, CallRecord[]>;
  byID?: Map<string, CallRecord>;
  loading?: Map<string, Promise<void>>;
  costs?: Map<string, CostTotal>;
  guards?: Map<string, Guard>;
  readOnly?: Map<string, boolean>;
  /** The "review: all was renamed" notice went out already. */
  legacyNotice?: boolean;
}

declare global {
  var __opencodeAutoMode: ProcessState | undefined;
}

/** Everything is optional on `ProcessState`: an earlier copy of the plugin (a hot reload keeps its object) may lack a field. */
export const processState = (): ProcessState => (globalThis.__opencodeAutoMode ??= {});
