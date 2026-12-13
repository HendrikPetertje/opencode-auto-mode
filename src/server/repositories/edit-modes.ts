import { field } from '../../shared/values.ts';
import { logError } from '../../utils/log.ts';
import { withTimeout } from '../../utils/timeout.ts';
import { type EditMode, editMode, type PermissionRule, permissionRules } from '../edit-mode.ts';
import type { AgentID, Ctx, SessionID } from '../types.ts';
import type { Notifier } from './notifier.ts';
import { processState } from './process-state.ts';

const CONTEXT_TIMEOUT_MS = 3_000;
/** Agent permissions rarely change; session lookups for the edit mode are cheap but frequent. */
const AGENT_RULES_MS = 10_000;
const EDIT_MODE_MS = 2_000;

/**
 * Plan mode and the like: OpenCode resolves the agent's permissions (config included) and the session can add
 * its own on top, last match wins. When they deny the edit tool, auto mode refuses other ways to change files.
 */
export function createEditModes(ctx: Ctx, notifier: Notifier) {
  const agentRules = new Map<string, { at: number; value: Promise<PermissionRule[]> }>();
  const modes = new Map<string, { at: number; value: Promise<EditMode> }>();
  const readOnlyNow = (processState().readOnly ??= new Map<string, boolean>());

  const rulesOfAgent = (agentID: string, directory: string | undefined): Promise<PermissionRule[]> => {
    const cacheKey = `${agentID}\u0000${directory ?? ''}`;
    const cached = agentRules.get(cacheKey);
    if (cached && Date.now() - cached.at < AGENT_RULES_MS) return cached.value;
    const value = withTimeout(
      ctx.agent.get({ agentID: agentID as AgentID, ...(directory ? { location: { directory } } : {}) }),
      CONTEXT_TIMEOUT_MS,
    ).then((got) => permissionRules(field(field(got, 'data'), 'permissions') ?? field(got, 'permissions')));
    value.catch(() => agentRules.delete(cacheKey));
    agentRules.set(cacheKey, { at: Date.now(), value });
    return value;
  };

  /** `agent` is the agent making the call; without it, the session's current agent. Unknown -> edits allowed (as before). */
  const editModeFor = (
    sessionID: string,
    agent: string | undefined,
    directory: string | undefined,
  ): Promise<EditMode> => {
    const cacheKey = `${sessionID}\u0000${agent ?? ''}`;
    const cached = modes.get(cacheKey);
    if (cached && Date.now() - cached.at < EDIT_MODE_MS) return cached.value;
    const value = (async () => {
      try {
        const got = await withTimeout(ctx.session.get({ sessionID: sessionID as SessionID }), CONTEXT_TIMEOUT_MS);
        const agentID: string | undefined = agent ?? got?.agent;
        const rules = agentID ? await rulesOfAgent(agentID, directory) : [];
        return editMode([...rules, ...permissionRules(got?.permissions)], directory);
      } catch (error) {
        logError(`edit mode ${sessionID}`, error);
        return { readOnly: false, editable: [] };
      }
    })();
    modes.set(cacheKey, { at: Date.now(), value });
    return value;
  };

  /** The UIs show the root session's mode (yolo pencil); tell them when that changes. */
  const note = (rootID: string, readOnly: boolean) => {
    if (readOnlyNow.get(rootID) === readOnly) return;
    readOnlyNow.set(rootID, readOnly);
    notifier.changed(rootID);
  };

  /** The session's agent or permissions changed: forget what we cached for it. */
  const forget = (sessionID: string) => {
    for (const cacheKey of modes.keys()) if (cacheKey.startsWith(`${sessionID}\u0000`)) modes.delete(cacheKey);
  };

  return { editModeFor, note, forget };
}

export type EditModes = ReturnType<typeof createEditModes>;
