import type { Notice } from '../../shared/notice.ts';

type Emitter = { events: { emit: (name: string, payload: unknown) => Promise<unknown> } };

/** Tells the TUI and GUI what happened: a session's decisions changed (`*` = global settings), a toast, `/am show`. Attached once the RPC is registered. */
export function createNotifier() {
  let registration: Emitter | undefined;
  const emit = (name: string, payload: unknown) => void registration?.events.emit(name, payload).catch(() => {});
  return {
    attach(next: Emitter) {
      registration = next;
    },
    changed: (rootID: string) => emit('changed', { rootID }),
    notice: (notice: Notice) => emit('notice', notice),
    show: (sessionID: string | undefined) => emit('show', { sessionID }),
  };
}

export type Notifier = ReturnType<typeof createNotifier>;
