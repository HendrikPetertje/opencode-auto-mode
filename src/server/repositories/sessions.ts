import { exactKey, isAlikeTool, OVERRIDES, type Override } from '../../shared/overrides.ts';
import type { SessionState } from '../types.ts';
import { processState } from './process-state.ts';
import type { Store } from './store.ts';

/** Drops modes that no longer exist (the old pattern-based "alike"). */
function validOverrides(stored: unknown): Record<string, Override> {
  const result: Record<string, Override> = {};
  if (stored && typeof stored === 'object') {
    for (const [key, value] of Object.entries(stored)) {
      if (OVERRIDES.includes(value as Override)) result[key] = value as Override;
    }
  }
  return result;
}

/** Removes every `allow` marker on rows of this tool (whole-tool allows are marked on their origin row). */
export function clearToolAllows(sess: SessionState, action: string): void {
  for (const [key, mode] of Object.entries(sess.overrides)) {
    if (mode === 'allow' && key.startsWith(`${action}\u0000`)) delete sess.overrides[key];
  }
}

/** A row's mode as the modal shows it: a whole-tool allow shows on every row of that tool. */
export function modeFor(sess: SessionState, alikeTools: readonly string[], action: string, subject: string): Override {
  const own = sess.overrides[exactKey(action, subject)];
  if (own) return own;
  return !isAlikeTool(action, alikeTools) && sess.always.includes(action) ? 'allow' : 'check';
}

/**
 * Per root session: the user's choices (persisted), and in memory only the reviewer's exact approvals,
 * refusals and denial counts.
 */
export function createSessions(store: Store) {
  const state = processState();
  const sessions = (state.sessions ??= new Map<string, SessionState>());
  const approvedExact = (state.approvedExact ??= new Map<string, Set<string>>());
  const refused = (state.refused ??= new Map<string, Map<string, string | undefined>>());
  const denials = (state.denials ??= new Map<string, { consecutive: number; total: number }>());

  const session = async (rootID: string): Promise<SessionState> => {
    let found = sessions.get(rootID);
    if (!found) {
      const stored = await store.load<Partial<SessionState>>(`session:${rootID}`, {});
      found = {
        overrides: validOverrides(stored.overrides),
        always: Array.isArray(stored.always) ? stored.always : [],
        alikes: Array.isArray(stored.alikes) ? stored.alikes : [],
      };
      sessions.set(rootID, found);
    }
    // Sessions loaded by an older copy of the plugin (hot reload) predate these fields and modes.
    found.always ??= [];
    found.alikes ??= [];
    found.overrides = validOverrides(found.overrides);
    return found;
  };

  const approved = (rootID: string) => {
    let set = approvedExact.get(rootID);
    if (!set) approvedExact.set(rootID, (set = new Set()));
    return set;
  };

  return {
    session,
    save: (rootID: string, value: SessionState) => store.save(`session:${rootID}`, value),
    approved,
    approvedExact,
    refused,
    denials,
  };
}

export type Sessions = ReturnType<typeof createSessions>;
