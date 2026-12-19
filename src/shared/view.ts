import { type CostTotal, cachedShare, emptyCost, formatUsd } from './cost.ts';
import type { Override } from './overrides.ts';
import { isAlikeTool } from './overrides.ts';
import type { Payload } from './payload.ts';
import { isGlobalKey, type SettingRow } from './settings.ts';

export function costDetail(cost: CostTotal | undefined): string {
  const total = cost ?? emptyCost();
  const share = cachedShare(total);
  const parts = [formatUsd(total), `${total.reviews} review${total.reviews === 1 ? '' : 's'}`];
  if (share !== undefined) parts.push(`${Math.round(share * 100)}% cached`);
  if (total.unpriced > 0) parts.push(`${total.unpriced} unpriced`);
  return parts.join(' · ');
}

/** Newest first. Yolo-allowed edits are noise; edits that yolo did not decide (dotfiles, outside the project) stay visible. */
export const visibleRecords = (payload: Payload | undefined) =>
  (payload?.records ?? [])
    .filter((record) => !(payload?.yoloEdits && record.edit && record.source === 'yolo'))
    .slice()
    .reverse();

/** What the desktop panel's filter menu offers; `limited` is the default. */
export type RecordFilter = 'limited' | 'decided' | 'all';
export const RECORD_FILTERS: readonly { id: RecordFilter; label: string }[] = [
  { id: 'limited', label: 'Limited: last 100 and everything approved or rejected' },
  { id: 'decided', label: 'Approved or rejected only' },
  { id: 'all', label: 'Everything' },
];
export const LIMITED_RECORDS = 100;

/** A call the user set `allow` or `deny` on (by itself or through a whole-tool allow). */
export const isDecided = (record: Payload['records'][number]) => record.override !== 'check';

/** `records` newest first (see `visibleRecords`); the order is kept. */
export function filterRecords(records: Payload['records'], filter: RecordFilter): Payload['records'] {
  if (filter === 'all') return records;
  if (filter === 'decided') return records.filter(isDecided);
  return records.filter((record, index) => index < LIMITED_RECORDS || isDecided(record));
}

/** The "allowed only" filter: the calls the user set allow on (newest per command), not the calls they covered later. */
export function allowedOrigins(records: Payload['records']): Payload['records'] {
  const seen = new Set<string>();
  return records.filter((record) => {
    const id = `${record.action}\u0000${record.subject}`;
    if (!record.allowOrigin || record.override !== 'allow' || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** "allow" means the whole tool, or alike calls for tools whose input is everything. */
export const overrideLabel = (value: Override, action: string, alikeTools: readonly string[]) =>
  value === 'allow' ? (isAlikeTool(action, alikeTools) ? 'allow alike' : 'allow tool') : value;

export const allowHint = (action: string, alikeTools: readonly string[]) =>
  isAlikeTool(action, alikeTools)
    ? 'allow alike: the reviewer allows later calls with the same kind of goal, this session'
    : `allow tool: every ${action} call is allowed, whatever its input, this session`;

/** A settings row that `h` / `l` can change (not the model picker or an action). */
export const isStepRow = (setting: SettingRow) =>
  setting.key !== 'model' && setting.key !== 'resetGuard' && setting.key !== 'openLogs';

/** The stored value behind a settings row; actions have none. */
export const settingValue = (state: Payload | undefined, setting: SettingRow): unknown => {
  if (!state || setting.key === 'resetGuard' || setting.key === 'openLogs') return undefined;
  return isGlobalKey(setting.key) ? state[setting.key] : state.settings[setting.key];
};

export function settingText(state: Payload | undefined, setting: SettingRow, logsLabel: string): string {
  if (setting.key === 'resetGuard') {
    const guard = state?.guard ?? 0;
    return guard > 0 ? `on guard · ${guard} reviews left` : 'off';
  }
  if (setting.key === 'openLogs') return logsLabel;
  const value = settingValue(state, setting);
  return typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value || 'not set');
}
