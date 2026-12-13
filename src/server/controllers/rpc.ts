import { AutoMode } from '../../rpc.ts';
import { parseModel } from '../../shared/options.ts';
import { OVERRIDES, type Override } from '../../shared/overrides.ts';
import { adjust, SETTING_ROWS, type SettingKey, visibleRows } from '../../shared/settings.ts';
import type { Server } from '../context.ts';
import { idleGuard } from '../guard.ts';
import { setOverride } from '../services/overrides.ts';
import { statePayload } from '../services/state-payload.ts';

/** The calls the TUI and GUI make: read the state, change global or project settings, set an override on a call. */
export async function registerRpc(s: Server) {
  const { ctx, settings, records, host, notifier } = s;

  const setGlobal = async (input: any) => {
    if (typeof input?.enabled === 'boolean') settings.global.enabled = input.enabled;
    if (typeof input?.yoloEdits === 'boolean') settings.global.yoloEdits = input.yoloEdits;
    await settings.saveGlobal();
    records.emit('*');
    return statePayload(s, input ?? {});
  };

  const setSetting = async (input: any) => {
    if (input?.key === 'openLogs') return statePayload(s, input ?? {});
    if (input?.key === 'resetGuard') {
      if (input?.sessionID) {
        const { rootID } = await host.sessionInfo(input.sessionID);
        await records.ensure(rootID);
        records.setGuard(rootID, idleGuard());
        records.emit(rootID);
      }
      return statePayload(s, input ?? {});
    }
    const info = input?.sessionID
      ? await host.sessionInfo(input.sessionID)
      : { projectKey: host.projectKeyFor(input?.directory) };
    const proj = await settings.project(info.projectKey);
    const key = input?.key as SettingKey;
    if (visibleRows(SETTING_ROWS, await host.memoryAvailable()).some((row) => row.key === key)) {
      if (key === 'model') {
        if (typeof input?.value === 'string' && parseModel(input.value))
          proj.settings = { ...proj.settings, model: input.value };
      } else {
        proj.settings = adjust(proj.settings, key, input?.input ?? 'toggle');
      }
      await settings.saveProject(info.projectKey, proj);
    }
    records.emit('*');
    return statePayload(s, input ?? {});
  };

  const override = async (input: any) => {
    const record = records.get(String(input?.recordID));
    const value = input?.value as Override;
    if (record && OVERRIDES.includes(value)) await setOverride(s, record, value);
    return statePayload(s, { sessionID: input?.sessionID ?? record?.sessionID });
  };

  const registration = await ctx.rpc.register(AutoMode, {
    state: async (input: any) => statePayload(s, input ?? {}),
    setGlobal,
    setSetting,
    setOverride: override,
  } as any);
  notifier.attach(registration as any);
  return registration;
}
