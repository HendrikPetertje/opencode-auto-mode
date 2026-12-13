import type { AutoMode } from '../../rpc.ts';
import type { Notice } from '../../shared/notice.ts';
import type { Ctx } from '../types.ts';

declare const register: Ctx['rpc']['register'];
type Registration = Awaited<ReturnType<typeof register<typeof AutoMode>>>;

/** Tells the TUI and GUI what happened: a session's decisions changed (`*` = global settings), a toast, `/am show`. Attached once the RPC is registered. */
export function createNotifier() {
  let registration: Registration | undefined;
  return {
    attach(next: Registration) {
      registration = next;
    },
    changed: (rootID: string) => void registration?.events.emit('changed', { rootID }).catch(() => {}),
    notice: (notice: Notice) => void registration?.events.emit('notice', { ...notice }).catch(() => {}),
    show: (sessionID: string | undefined) => void registration?.events.emit('show', { sessionID }).catch(() => {}),
  };
}

export type Notifier = ReturnType<typeof createNotifier>;
