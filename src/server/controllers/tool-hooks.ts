import { describe } from '../../utils/describe.ts';
import { logError } from '../../utils/log.ts';
import type { Server } from '../context.ts';
import { EDIT_ACTIONS } from '../tiers.ts';

/** Shows every tool call as a row the moment it starts, and marks the ones that ran without a permission check. */
export async function registerToolHooks(s: Server) {
  const { ctx, settings, records, host, editModes } = s;

  const before = await ctx.tool.hook('execute.before', async (event: any) => {
    try {
      if (records.has(String(event.id))) return;
      const info = await host.sessionInfo(event.sessionID);
      await records.ensure(info.rootID);
      if (info.rootID === event.sessionID && event.agent) {
        void editModes
          .editModeFor(event.sessionID, event.agent, info.directory)
          .then((mode) => editModes.note(info.rootID, mode.readOnly));
      }
      records.upsert({
        id: String(event.id),
        sessionID: event.sessionID,
        rootID: info.rootID,
        action: event.tool,
        subject: describe(event.tool, event.input),
        resources: [],
        status: settings.global.enabled ? 'running' : 'off',
        source: settings.global.enabled ? 'tool' : 'off',
        reason: '',
        at: Date.now(),
        edit: EDIT_ACTIONS.has(event.tool),
      });
    } catch (error) {
      logError('execute.before', error);
    }
  });

  const after = await ctx.tool.hook('execute.after', async (event: any) => {
    const record = records.get(String(event.id));
    if (!record || record.status !== 'running') return;
    record.status = 'allow';
    record.source = 'tool';
    record.reason =
      event.status === 'error' ? 'ran without a permission check (failed)' : 'ran without a permission check';
    records.emit(record.rootID);
  });

  return [before, after];
}
