import { exactKey } from '../../shared/overrides.ts';
import { SETTING_ROWS, visibleRows } from '../../shared/settings.ts';
import { NO_MODEL } from '../config.ts';
import type { Server } from '../context.ts';
import { modeFor } from '../repositories/sessions.ts';

/** What the `state` RPC returns to the TUI and GUI for a session (or, without one, a directory). */
export async function statePayload(s: Server, input: { sessionID?: string; directory?: string }) {
  const { options, settings, sessions, records, host, editModes } = s;
  const info = input.sessionID
    ? await host.sessionInfo(input.sessionID)
    : { rootID: '', projectKey: host.projectKeyFor(input.directory), directory: input.directory };
  const proj = await settings.project(info.projectKey);
  const sess = info.rootID ? await sessions.session(info.rootID) : undefined;
  await records.ensure(info.rootID);
  const list = records.list(info.rootID).map((record) => ({
    ...record,
    override: sess ? modeFor(sess, options.alikeTools, record.action, record.subject) : 'check',
    /** The user set allow on this exact call (the rule's origin), not just covered by it. */
    allowOrigin: sess?.overrides[exactKey(record.action, record.subject)] === 'allow',
  }));
  const readOnly = info.rootID ? (await editModes.editModeFor(info.rootID, undefined, info.directory)).readOnly : false;
  if (info.rootID) editModes.note(info.rootID, readOnly);
  const model = s.reviewerFor(proj.settings);
  return {
    enabled: settings.global.enabled,
    yoloEdits: settings.global.yoloEdits,
    notifyToast: settings.global.notifyToast === true,
    notifyPush: settings.global.notifyPush === true,
    /** The session's agent can't edit files (plan mode): yolo is inactive. */
    readOnly,
    settings: proj.settings,
    rows: visibleRows(SETTING_ROWS, await host.memoryAvailable()),
    problem: model ? null : NO_MODEL,
    model: model ? `${model.providerID}/${model.id}` : null,
    keybind: options.keybind,
    rootID: info.rootID,
    records: list,
    allowed: { tools: sess?.always ?? [], alikes: sess?.alikes ?? [] },
    alikeTools: options.alikeTools,
    cost: records.cost(info.rootID),
    guard: records.guard(info.rootID).remaining,
  };
}
