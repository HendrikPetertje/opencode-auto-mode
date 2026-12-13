/** What `/am` and `/auto-mode` understand. Pure: the server command, the TUI and the desktop app all parse with this. */
export type Command =
  | { kind: 'show' }
  | { kind: 'status' }
  | { kind: 'enabled'; value: boolean }
  | { kind: 'guard-off' }
  | { kind: 'yolo'; value: boolean }
  | { kind: 'notify'; channel: 'toast' | 'push' | 'all'; value: boolean }
  | { kind: 'help'; problem?: string };

export const USAGE = [
  '/am [show]            open auto mode (terminal and desktop)',
  '/am status            what is on',
  '/am on | off          auto mode',
  '/am guard off        end vigilance mode for this session',
  '/am yolo on | off     file yolo',
  '/am notify toast|push on|off    notification channels (or `notify on|off` for both)',
].join('\n');

const switches: Record<string, boolean> = {
  on: true,
  true: true,
  yes: true,
  '1': true,
  off: false,
  false: false,
  no: false,
  '0': false,
};

/** `text` is what follows the command name; a leading `/am` or `/auto-mode` is ignored. */
export function parseCommand(text: string): Command {
  const words = text
    .trim()
    .toLowerCase()
    .replace(/^\/(am|auto-mode)\b/, '')
    .split(/\s+/)
    .filter(Boolean);
  const [first, second, third] = words;
  const value = (word: string | undefined) => (word === undefined ? undefined : switches[word]);
  const [firstValue, secondValue, thirdValue] = [value(first), value(second), value(third)];

  if (!first || first === 'show' || first === 'open') return { kind: 'show' };
  if (first === 'help') return { kind: 'help' };
  if (first === 'status') return { kind: 'status' };
  if (words.length === 1 && firstValue !== undefined) return { kind: 'enabled', value: firstValue };
  if (first === 'guard' && (second === 'off' || second === 'reset' || second === 'end')) return { kind: 'guard-off' };
  if (first === 'yolo' && secondValue !== undefined) return { kind: 'yolo', value: secondValue };
  if (first === 'notify') {
    if (secondValue !== undefined && !third) return { kind: 'notify', channel: 'all', value: secondValue };
    if ((second === 'toast' || second === 'push') && thirdValue !== undefined) {
      return { kind: 'notify', channel: second, value: thirdValue };
    }
  }
  return { kind: 'help', problem: `not understood: ${words.join(' ')}` };
}
