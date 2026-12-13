/** Tells the TUI and GUI that a session's decisions changed (`*` = global settings). Attached once the RPC is registered. */
export function createNotifier() {
  let registration: { events: { emit: (name: string, payload: unknown) => Promise<unknown> } } | undefined;
  return {
    attach(next: { events: { emit: (name: string, payload: unknown) => Promise<unknown> } }) {
      registration = next;
    },
    changed(rootID: string) {
      void registration?.events.emit('changed', { rootID }).catch(() => {});
    },
  };
}

export type Notifier = ReturnType<typeof createNotifier>;
