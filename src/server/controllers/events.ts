import { logError } from '../../utils/log.ts';
import type { Server } from '../context.ts';
import { clearPushFor } from '../services/notify.ts';
import { allowFromPrompt } from '../services/overrides.ts';

/**
 * Follows OpenCode's events: "always allow" on a prompt becomes an allow for this session, and a changed agent or
 * permission set drops the cached edit mode. Runs until the signal aborts.
 */
export function subscribeEvents(s: Server, signal: AbortSignal) {
  const { ctx, host, records, editModes } = s;
  const asked = new Map<string, { sessionID: string; action: string; callID?: string }>();

  void (async () => {
    try {
      for await (const event of ctx.event.subscribe({
        types: ['permission.asked', 'permission.replied', 'session.agent.selected', 'session.permissions'],
        signal,
      } as any) as AsyncIterable<any>) {
        if (event.type === 'session.agent.selected' || event.type === 'session.permissions') {
          const sessionID = event.data?.sessionID;
          if (typeof sessionID !== 'string') continue;
          editModes.forget(sessionID);
          const info = await host.sessionInfo(sessionID);
          if (info.rootID !== sessionID) continue;
          const agent = event.type === 'session.agent.selected' ? event.data.agent : undefined;
          editModes.note(info.rootID, (await editModes.editModeFor(sessionID, agent, info.directory)).readOnly);
        } else if (event.type === 'permission.asked') {
          const data = event.data;
          asked.set(data.id, { sessionID: data.sessionID, action: data.action, callID: data.source?.id });
        } else if (event.type === 'permission.replied') {
          const request = asked.get(event.data.requestID);
          asked.delete(event.data.requestID);
          if (!request?.callID) continue;
          const info = await host.sessionInfo(request.sessionID);
          await records.ensure(info.rootID);
          // One tool call can hold several rows (`<callID>:<action>:<time>`); take the latest for this action.
          const record = [...records.list(info.rootID)]
            .reverse()
            .find(
              (r) => r.action === request.action && (r.id === request.callID || r.id.startsWith(`${request.callID}:`)),
            );
          if (!record) continue;
          // Answered: a phone should stop showing the question.
          clearPushFor(s, record);
          if (event.data.reply === 'always') await allowFromPrompt(s, record, request.sessionID);
        }
      }
    } catch (error) {
      if (!signal.aborted) logError('event subscription', error);
    }
  })();
}
