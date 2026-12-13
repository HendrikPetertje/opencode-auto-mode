import type { CostTotal } from './cost.ts';
import type { AlikeEntry, Override } from './overrides.ts';
import type { CallRecord } from './records.ts';
import type { ProjectSettings, SettingRow } from './settings.ts';
import { isRecord } from './values.ts';

/** What the server's `state` RPC returns; both UIs keep one per session. */
export interface Payload {
  enabled: boolean;
  yoloEdits: boolean;
  notifyToast: boolean;
  notifyPush: boolean;
  /** The session's agent can't edit files (plan mode): yolo is inactive. */
  readOnly?: boolean;
  settings: ProjectSettings;
  rows: SettingRow[];
  problem: string | null;
  model: string | null;
  keybind?: string;
  rootID: string;
  records: (CallRecord & { override: Override; allowOrigin?: boolean })[];
  /** What "allow" (modal) and "always allow" (prompt) allowed this session. */
  allowed?: { tools: string[]; alikes: AlikeEntry[] };
  /** The `alikeTools` option: where "allow" means "allow alike". */
  alikeTools?: string[];
  cost: CostTotal;
  /** Guarded reviews left after a deny; 0 when not on guard. */
  guard: number;
}

/** One decision as the UIs get it: the record plus the user's override on it. */
export type Row = Payload['records'][number];

/** A `state` reply: it always carries the project's settings, which is all the windows check. */
export const isPayload = (value: unknown): value is Payload => isRecord(value) && isRecord(value.settings);
