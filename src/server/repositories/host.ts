import { logError } from '../../utils/log.ts';
import { withTimeout } from '../../utils/timeout.ts';
import type { ResolvedOptions } from '../config.ts';
import type { Ctx, SessionID, SessionInfo } from '../types.ts';

const CONTEXT_TIMEOUT_MS = 3_000;
/** Tools of the memory plugin's MCP server (`memory_aim_memory_read_all`, ...). */
const MEMORY_TOOL = /(^|_)aim_memory_/;
/** MCP servers can come and go; re-check the tool list at most this often. */
const MEMORY_CHECK_MS = 30_000;

/** What auto mode asks OpenCode: which session and project a call belongs to, its messages, and which plugins exist. */
export function createHost(ctx: Ctx, options: ResolvedOptions) {
  const infoCache = new Map<string, SessionInfo>();

  const sessionInfo = async (sessionID: string): Promise<SessionInfo> => {
    const cached = infoCache.get(sessionID);
    if (cached) return cached;
    let info: SessionInfo = {
      rootID: sessionID,
      projectKey: `dir:${ctx.location?.directory ?? 'unknown'}`,
      directory: ctx.location?.directory,
    };
    try {
      const got = await withTimeout(ctx.session.get({ sessionID: sessionID as SessionID }), CONTEXT_TIMEOUT_MS);
      const directory: string | undefined = got?.location?.directory ?? ctx.location?.directory;
      const projectKey = got?.projectID ? `id:${got.projectID}` : `dir:${directory}`;
      const rootID = got?.parentID ? (await sessionInfo(got.parentID)).rootID : sessionID;
      info = { rootID, projectKey, directory, provider: got?.model?.providerID };
      infoCache.set(sessionID, info);
    } catch (error) {
      logError(`session lookup ${sessionID}`, error);
    }
    return info;
  };

  /** The project a call without a session (the home screen) belongs to. */
  const projectKeyFor = (directory: string | undefined) => `dir:${directory ?? ctx.location?.directory}`;

  const messagesFor = async (sessionID: string): Promise<unknown[]> => {
    try {
      const messages = await withTimeout(
        ctx.session.context({ sessionID: sessionID as SessionID }),
        CONTEXT_TIMEOUT_MS,
      );
      return Array.isArray(messages) ? messages : [];
    } catch (error) {
      logError(`session context ${sessionID}`, error);
      return [];
    }
  };

  // The `.aim` memory belongs to a separate plugin (memory MCP). Without it, auto mode
  // neither reads memory nor shows its settings, so the plugin works on its own.
  let memoryCheck: { at: number; value: Promise<boolean> } | undefined;
  const memoryAvailable = (): Promise<boolean> => {
    if (options.memory !== 'auto') return Promise.resolve(options.memory === true);
    if (memoryCheck && Date.now() - memoryCheck.at < MEMORY_CHECK_MS) return memoryCheck.value;
    const value = ctx.tool
      .list()
      .then((tools: readonly { id: string }[]) => tools.some((tool) => MEMORY_TOOL.test(tool.id)))
      .catch((error: unknown) => {
        logError('memory plugin check', error);
        return false;
      });
    memoryCheck = { at: Date.now(), value };
    return value;
  };

  return { sessionInfo, projectKeyFor, messagesFor, memoryAvailable, directory: () => ctx.location?.directory };
}

export type Host = ReturnType<typeof createHost>;
