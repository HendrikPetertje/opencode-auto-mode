import type { Plugin } from '@opencode/plugin';
import type { AlikeEntry, Override } from '../shared/overrides.ts';
import type { ProjectSettings } from '../shared/settings.ts';

export type Ctx = Plugin.Context;

declare const toolHook: Ctx['tool']['hook'];
declare const permissionHook: Ctx['permission']['hook'];
type CallbackInput<F extends (...args: never[]) => unknown> = Parameters<F>[1] extends (input: infer I) => unknown
  ? I
  : never;
/** What the hooks of OpenCode hand us (the plugin API doesn't export these names). */
export type ToolBefore = CallbackInput<typeof toolHook<'execute.before'>>;
export type ToolAfter = CallbackInput<typeof toolHook<'execute.after'>>;
export type PermissionEvent = CallbackInput<typeof permissionHook<'evaluate'>>;
/** OpenCode's agent ID (a branded string). */
export type AgentID = Parameters<Ctx['agent']['get']>[0]['agentID'];
/** OpenCode's session ID (a branded string). */
export type SessionID = Parameters<Ctx['session']['get']>[0]['sessionID'];

/** What the windows send. The RPC schemas are loose objects, so every field is checked where it is used. */
export interface WindowInput {
  sessionID?: string;
  directory?: string;
}
export interface GlobalInput extends WindowInput {
  enabled?: boolean;
  yoloEdits?: boolean;
  notifyToast?: boolean;
  notifyPush?: boolean;
}
export interface SettingInput extends WindowInput {
  key?: string;
  input?: 'toggle' | 'left' | 'right';
  value?: string;
}
export interface OverrideInput extends WindowInput {
  recordID?: string;
  value?: string;
}
export interface CommandInput extends WindowInput {
  text?: string;
}

export interface ModelRef {
  providerID: string;
  id: string;
}

export interface SessionState {
  overrides: Record<string, Override>;
  /** "Allow" on an ordinary tool: every call to it, whatever the input. */
  always: string[];
  /** "Allow" on a `alikeTools` tool: the reviewer compares later calls with these. */
  alikes: AlikeEntry[];
}

export interface ProjectState {
  settings: ProjectSettings;
}

export interface SessionInfo {
  rootID: string;
  projectKey: string;
  directory?: string;
  /** Provider of the session's selected model, when it has one. */
  provider?: string;
}
