import { parseCommand, USAGE } from '../../shared/commands.ts';
import type { Notice } from '../../shared/notice.ts';
import type { Server } from '../context.ts';
import { resetGuard, updateGlobal } from './actions.ts';

export interface CommandResult {
  message: string;
  variant: Notice['variant'];
}

const onOff = (value: boolean) => (value ? 'on' : 'off');

/** Runs `/am ...` text for a session (or, without one, a directory) and says what happened in one short message. */
export async function runCommand(
  s: Server,
  input: { sessionID?: string; directory?: string; text: string },
): Promise<CommandResult> {
  const command = parseCommand(input.text);
  const { global } = s.settings;
  const info = input.sessionID ? await s.host.sessionInfo(input.sessionID) : undefined;

  switch (command.kind) {
    case 'show':
      s.notifier.show(input.sessionID);
      return { message: '', variant: 'info' };
    case 'help':
      return {
        message: command.problem ? `${command.problem}\n${USAGE}` : USAGE,
        variant: command.problem ? 'warning' : 'info',
      };
    case 'enabled':
      await updateGlobal(s, { enabled: command.value });
      return { message: `Auto mode ${onOff(command.value)}`, variant: 'success' };
    case 'yolo':
      await updateGlobal(s, { yoloEdits: command.value });
      return { message: `File yolo ${onOff(command.value)}`, variant: 'success' };
    case 'notify': {
      const patch = {
        ...(command.channel !== 'push' ? { notifyToast: command.value } : {}),
        ...(command.channel !== 'toast' ? { notifyPush: command.value } : {}),
      };
      await updateGlobal(s, patch);
      const what =
        command.channel === 'all'
          ? 'Toast and push notifications'
          : `${command.channel === 'toast' ? 'Toast' : 'Push'} notifications`;
      return { message: `${what} ${onOff(command.value)}`, variant: 'success' };
    }
    case 'guard-off': {
      if (!info?.rootID)
        return { message: 'Vigilance mode belongs to a session: run this inside one.', variant: 'warning' };
      const wasOn = await resetGuard(s, info.rootID);
      return {
        message: wasOn ? 'Vigilance mode off' : 'Vigilance mode was not on',
        variant: wasOn ? 'success' : 'info',
      };
    }
    case 'status': {
      const proj = await s.settings.project(info?.projectKey ?? s.host.projectKeyFor(input.directory));
      const reviewer = s.reviewerFor(proj.settings);
      const guard = info?.rootID ? s.records.guard(info.rootID).remaining : 0;
      const lines = [
        `Auto mode ${onOff(global.enabled)}, file yolo ${onOff(global.yoloEdits)}`,
        `Vigilance ${guard > 0 ? `on, ${guard} reviews left` : 'off'}`,
        `Toast ${onOff(global.notifyToast)}, push ${onOff(global.notifyPush)}`,
        `Reviewer ${reviewer ? `${reviewer.providerID}/${reviewer.id}` : 'not set'}`,
      ];
      return { message: lines.join(' · '), variant: 'info' };
    }
  }
}
