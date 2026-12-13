import type { Plugin } from '@opencode/plugin';
import type { AlikeEntry, Override } from '../shared/overrides.ts';
import type { ProjectSettings } from '../shared/settings.ts';

export type Ctx = Plugin.Context;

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
