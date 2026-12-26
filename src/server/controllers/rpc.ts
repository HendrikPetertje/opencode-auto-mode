import { AutoMode } from '../../rpc.ts';
import { parseModel } from '../../shared/options.ts';
import { OVERRIDES, type Override } from '../../shared/overrides.ts';
import {
  adjust,
  type GlobalKey,
  isGlobalKey,
  SETTING_ROWS,
  type SettingKey,
  visibleRows,
} from '../../shared/settings.ts';
import { configFile } from '../../utils/config-file.ts';
import type { Server } from '../context.ts';
import { resetGuard, updateGlobal } from '../services/actions.ts';
import { runCommand } from '../services/commands.ts';
import { announceLegacyReview } from '../services/legacy.ts';
import { setOverride } from '../services/overrides.ts';
import { statePayload } from '../services/state-payload.ts';
import type { CommandInput, GlobalInput, OverrideInput, SettingInput, WindowInput } from '../types.ts';

/** The calls the TUI and GUI make: read the state, change global or project settings, set an override on a call. */
export async function registerRpc(s: Server) {
  const { ctx, settings, records, host, notifier } = s;

  const setGlobal = async (input: GlobalInput) => {
    await updateGlobal(s, {
      enabled: input.enabled,
      yoloEdits: input.yoloEdits,
      notifyToast: input.notifyToast,
      notifyPush: input.notifyPush,
    });
    return statePayload(s, input);
  };

  const setSetting = async (input: SettingInput) => {
    if (input.key === 'openLogs') return statePayload(s, input);
    if (input.key === 'resetGuard') {
      if (input.sessionID) await resetGuard(s, (await host.sessionInfo(input.sessionID)).rootID);
      return statePayload(s, input);
    }
    if (isGlobalKey(input.key)) {
      // h/l set a value, space flips it.
      const key: GlobalKey = input.key;
      const value = input.input === 'left' ? false : input.input === 'right' ? true : !settings.global[key];
      await updateGlobal(s, { [key]: value });
      return statePayload(s, input);
    }
    const info = input.sessionID
      ? await host.sessionInfo(input.sessionID)
      : { projectKey: host.projectKeyFor(input.directory) };
    const proj = await settings.project(info.projectKey);
    const key = input.key as SettingKey;
    if (visibleRows(SETTING_ROWS, await host.memoryAvailable()).some((row) => row.key === key)) {
      if (key === 'model') {
        if (typeof input.value === 'string' && parseModel(input.value))
          proj.settings = { ...proj.settings, model: input.value };
      } else {
        proj.settings = adjust(proj.settings, key, input.input ?? 'toggle');
      }
      await settings.saveProject(info.projectKey, proj);
    }
    records.emit('*');
    return statePayload(s, input);
  };

  const override = async (input: OverrideInput) => {
    const record = records.get(String(input.recordID));
    const { value } = input;
    if (record && isOverride(value)) await setOverride(s, record, value);
    return statePayload(s, { sessionID: input.sessionID ?? record?.sessionID });
  };

  const command = async (input: CommandInput) => {
    const result = await runCommand(s, {
      sessionID: input.sessionID,
      directory: input.directory,
      text: String(input.text ?? ''),
    });
    return { ...(await statePayload(s, input)), message: result.message, variant: result.variant };
  };

  // The RPC schemas are loose objects (src/rpc.ts), so each handler reads its input as the shape its window sends.
  const registration = await ctx.rpc.register(AutoMode, {
    state: async (input) => {
      announceLegacyReview(s);
      return statePayload(s, input as WindowInput);
    },
    setGlobal: async (input) => setGlobal(input as GlobalInput),
    setSetting: async (input) => setSetting(input as SettingInput),
    setOverride: async (input) => override(input as OverrideInput),
    command: async (input) => command(input as CommandInput),
    configFile: async () => ({ path: configFile() }),
  });
  notifier.attach(registration);
  return registration;
}

const isOverride = (value: unknown): value is Override =>
  typeof value === 'string' && (OVERRIDES as readonly string[]).includes(value);
