import { type Options, REVIEW_LEVELS, type ReviewLevel } from './options.ts';

/** Remembered across projects and sessions; on/off and yolo are footer buttons in the modal, the rest are settings rows. */
export interface GlobalSettings {
  enabled: boolean;
  yoloEdits: boolean;
  /** Toast in the terminal and desktop app when auto mode asks you to decide or blocks a call. */
  notifyToast: boolean;
  /** Push notification to your phones for the same. */
  notifyPush: boolean;
}

/** The settings rows that change a `GlobalSettings` value instead of a project's. */
export const GLOBAL_KEYS = ['notifyToast', 'notifyPush'] as const;
export type GlobalKey = (typeof GLOBAL_KEYS)[number];
export const isGlobalKey = (key: unknown): key is GlobalKey => (GLOBAL_KEYS as readonly unknown[]).includes(key);

/** Remembered per project; edited in the modal's settings view. */
export interface ProjectSettings {
  globalAgentsMd: boolean;
  projectAgentsMd: boolean;
  globalMemory: boolean;
  projectMemory: boolean;
  messages: number;
  review: ReviewLevel;
  /** Reviewer as "provider/model"; starts as the `model` option, changed with the picker. */
  model: string;
}

export function globalDefaults(options: Options): GlobalSettings {
  return {
    enabled: options.enabled,
    yoloEdits: options.yoloEdits,
    notifyToast: options.notify.toast,
    notifyPush: options.notify.push,
  };
}

export function projectDefaults(options: Options): ProjectSettings {
  return {
    globalAgentsMd: options.includeAgentsMd.global,
    projectAgentsMd: options.includeAgentsMd.project,
    globalMemory: options.includeMemory.global,
    projectMemory: options.includeMemory.project,
    messages: options.messages,
    model: options.model ? `${options.model.providerID}/${options.model.id}` : '',
    review: options.review,
  };
}

export type SettingKey = keyof ProjectSettings;
/** Rows that run an action instead of changing a stored setting. */
export type ActionKey = 'resetGuard' | 'openLogs';

export interface SettingRow {
  key: SettingKey | GlobalKey | ActionKey;
  label: string;
  icon: 'globe' | 'folder' | 'messages' | 'review' | 'model' | 'guard' | 'logs' | 'bell';
  description: string;
}

export const SETTING_ROWS: readonly SettingRow[] = [
  {
    key: 'model',
    label: 'Reviewer model',
    icon: 'model',
    description: 'space: pick the model that reviews tool calls.',
  },
  {
    key: 'globalAgentsMd',
    label: 'Global AGENTS.md',
    icon: 'globe',
    description: 'Send the global AGENTS.md to the reviewer.',
  },
  {
    key: 'projectAgentsMd',
    label: 'Project AGENTS.md',
    icon: 'folder',
    description: "Send the project's AGENTS.md to the reviewer.",
  },
  {
    key: 'globalMemory',
    label: 'Global memory',
    icon: 'globe',
    description: 'Send the global memory graph to the reviewer.',
  },
  {
    key: 'projectMemory',
    label: 'Project memory',
    icon: 'folder',
    description: 'Send the project memory graph to the reviewer.',
  },
  {
    key: 'messages',
    label: 'Recent messages',
    icon: 'messages',
    description: 'How many of your latest messages (plus the tool calls since) the reviewer sees. h/l to change.',
  },
  {
    key: 'review',
    label: 'Review',
    icon: 'review',
    description:
      'explain: like auto, but what would ask you still asks you, with a note on what it does and how it could go wrong.\nauto (default): the reviewer decides, also on what OpenCode would allow.\nprompts: the reviewer only reviews what would ask you; what OpenCode allows is left alone.',
  },
  {
    key: 'notifyToast',
    label: 'Toast notifications',
    icon: 'bell',
    description:
      'Show a toast in the terminal and desktop app when auto mode asks you to decide (with the reason) or blocks a call (with a reminder that vigilance mode is on). Remembered for all projects.',
  },
  {
    key: 'notifyPush',
    label: 'Push notifications (work in progress)',
    icon: 'bell',
    description:
      'Work in progress: send the same to your phones through OpenCode push. Needs a phone registered for push, which the iOS app does not do yet, so nothing arrives for now. Remembered for all projects.',
  },
  {
    key: 'resetGuard',
    label: 'Reset vigilance mode',
    icon: 'guard',
    description:
      'After a deny, the next 10 reviewed calls in this session get a full review with the denials in view (each new deny restarts the count). space: end it now.',
  },
  {
    key: 'openLogs',
    label: 'Open log folder',
    icon: 'logs',
    description:
      'decisions.jsonl (every decision) and plugin.log (errors), latest 1000 lines each. space: open the folder.',
  },
];

/** Applies a space/h/l press to one setting. */
export function adjust(
  settings: ProjectSettings,
  key: SettingKey,
  input: 'toggle' | 'left' | 'right',
): ProjectSettings {
  const next = { ...settings };
  if (key === 'model') return next;
  if (key === 'messages') {
    const step = input === 'left' ? -1 : 1;
    next.messages = input === 'toggle' ? settings.messages : Math.max(0, Math.min(50, settings.messages + step));
    return next;
  }
  if (key === 'review') {
    const last = REVIEW_LEVELS.length - 1;
    const at = Math.max(0, REVIEW_LEVELS.indexOf(settings.review));
    const to =
      input === 'toggle'
        ? (at + 1) % REVIEW_LEVELS.length
        : Math.max(0, Math.min(last, at + (input === 'left' ? -1 : 1)));
    next.review = REVIEW_LEVELS[to];
    return next;
  }
  next[key] = input === 'toggle' ? !settings[key] : input === 'right';
  return next;
}

/** Settings that only exist when the memory plugin (`.aim` knowledge graph) is installed. */
export const MEMORY_KEYS = new Set<keyof ProjectSettings>(['globalMemory', 'projectMemory']);

/** Settings rows as shown: the memory rows are hidden without the memory plugin. */
export function visibleRows<Row extends { key: string }>(rows: readonly Row[], memory: boolean): Row[] {
  return memory ? [...rows] : rows.filter((row) => !MEMORY_KEYS.has(row.key as keyof ProjectSettings));
}

/** The settings a review uses: memory is never read without the memory plugin, whatever was saved. */
export function effectiveSettings(settings: ProjectSettings, memory: boolean): ProjectSettings {
  return memory ? settings : { ...settings, globalMemory: false, projectMemory: false };
}
