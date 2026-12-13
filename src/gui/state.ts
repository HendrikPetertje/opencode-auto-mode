import type { MountedSession } from '@opencode/plugin/gui';
import { AutoMode } from '../rpc.ts';
import type { Payload } from '../shared/payload.ts';
import type { Ctx } from './declarations.ts';

export type View = 'decisions' | 'settings';
export type Session = MountedSession | undefined;

/** Everything the components share: the plugin context, the per-session state, and the actions on it. */
export interface App {
  ctx: Ctx;
  store: { states: Record<string, Payload> };
  key: (session: Session) => string;
  refresh: (session: Session) => Promise<void>;
  call: (method: string, session: Session, input: Record<string, unknown>) => Promise<void>;
  open: (session: Session, recordID?: string, view?: View) => void;
  pickModel: (session: Session) => Promise<void>;
}

/** The store, the RPC glue and the server's `changed` events. `dispose` stops the subscription. */
export function createState(ctx: Ctx) {
  const [store, update] = ctx.storage.memory('auto-mode', { initial: { states: {} as Record<string, Payload> } });
  const rpc = () => ctx.client.rpc(AutoMode) as any;
  const key = (s: Session) => s?.id ?? 'home';

  const apply = (id: string | undefined, payload: any) => {
    if (payload && typeof payload === 'object') update((d) => void (d.states[id ?? 'home'] = payload as Payload));
  };
  const refresh = async (session: Session) => {
    try {
      apply(session?.id, await rpc().state({ sessionID: session?.id, directory: session?.directory }));
    } catch {
      // The server registers its RPC a moment after start; the next `changed` event retries.
    }
  };
  const call = async (method: string, session: Session, input: Record<string, unknown>) => {
    try {
      apply(session?.id, await rpc()[method]({ sessionID: session?.id, directory: session?.directory, ...input }));
    } catch (error) {
      ctx.toast.show?.({ title: 'Auto mode', description: String((error as Error)?.message ?? error) } as any);
    }
  };

  let stop: (() => void) | undefined;
  try {
    stop = rpc().events.on('changed', () => {
      void refresh(ctx.sessions.current());
      for (const id of Object.keys(store.states)) {
        if (id !== ctx.sessions.current()?.id && id !== 'home')
          void refresh(ctx.sessions.list().find((s) => s.id === id) as any);
      }
    });
  } catch {}
  void refresh(ctx.sessions.current());

  return { ctx, store, key, refresh, call, dispose: () => stop?.() };
}
