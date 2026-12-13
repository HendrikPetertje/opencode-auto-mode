import type { Plugin } from '@opencode/plugin/tui';
import { AutoMode } from '../rpc.ts';
import type { Payload } from '../shared/payload.ts';
import { logError } from '../utils/log.ts';

export type View = 'decisions' | 'settings';
export type Context = Plugin.Context;

const initial = { states: {} as Record<string, Payload>, sidebars: 0, frame: 0, keybind: '<leader>d' };
export type Store = typeof initial;

/** Everything the components share: the plugin context, the per-session state, and the actions on it. */
export interface App {
  context: Context;
  store: Store;
  update: (change: (draft: Store) => void) => void;
  /** The session shown by the current route; the slots do not always pass it (a new chat has none yet). */
  currentSession: () => string | undefined;
  key: (sessionID: string | undefined) => string;
  refresh: (sessionID: string | undefined) => Promise<void>;
  call: (method: string, sessionID: string | undefined, input: Record<string, unknown>) => Promise<void>;
  open: (sessionID: string | undefined, recordID?: string, view?: View) => void;
  pickModel: (sessionID: string | undefined) => Promise<void>;
}

/** The store, the RPC glue and the server's `changed` events. `dispose` stops the spinner and the subscription. */
export function createState(context: Context) {
  const [store, update] = context.storage.memory('auto-mode', { initial });
  const rpc = () => context.client.rpc(AutoMode) as any;
  const currentSession = () => {
    const route = context.ui.router.current();
    return route?.type === 'session' ? route.sessionID : undefined;
  };
  const key = (sessionID: string | undefined) => sessionID ?? 'home';
  const directory = () => context.location?.directory ?? context.data.location.default()?.directory;

  const keep = (sessionID: string | undefined, payload: any) => {
    if (!payload || typeof payload !== 'object') return;
    update((draft) => {
      draft.states[key(sessionID)] = payload as Payload;
      if (typeof payload.keybind === 'string') draft.keybind = payload.keybind;
    });
  };
  const refresh = async (sessionID: string | undefined) => {
    try {
      keep(sessionID, await rpc().state({ sessionID, directory: directory() }));
    } catch (error) {
      // The server registers its RPC a moment after the TUI starts; the next `changed` event retries.
      if ((error as any)?.type !== 'rpc.unavailable') logError(`tui refresh ${sessionID ?? 'home'}`, error);
    }
  };
  const call = async (method: string, sessionID: string | undefined, input: Record<string, unknown>) => {
    try {
      keep(sessionID, await rpc()[method]({ sessionID, directory: directory(), ...input }));
    } catch (error) {
      logError(`tui ${method}`, error);
    }
  };

  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = rpc().events.on('changed', () => {
      const ids = new Set([...Object.keys(store.states), key(currentSession())]);
      for (const id of ids) void refresh(id === 'home' ? undefined : id);
    });
  } catch (error) {
    logError('tui events.on changed', error);
  }
  const spinner = setInterval(() => {
    const busy = Object.values(store.states).some((state) => state.records?.some((r) => r.status === 'reviewing'));
    if (busy) update((draft) => void (draft.frame = (draft.frame + 1) % 600));
  }, 140);
  void refresh(currentSession());

  const dispose = () => {
    clearInterval(spinner);
    unsubscribe?.();
  };
  return { context, store, update, currentSession, key, refresh, call, dispose };
}
