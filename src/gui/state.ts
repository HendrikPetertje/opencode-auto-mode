import type { MountedSession } from '@opencode/plugin/gui';
import { AutoMode } from '../rpc.ts';
import type { Notice } from '../shared/notice.ts';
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
  command: (session: Session, text: string) => Promise<CommandAnswer | undefined>;
}

/** What `command` returns: a one-line answer for a toast (empty when there is nothing to say). */
export interface CommandAnswer {
  message: string;
  variant: Notice['variant'];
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

  const stops: (() => void)[] = [];
  /** Listens to one of the server's RPC events. The RPC wraps the payload (`{ type, data }`); the handler gets `data`. */
  const on = (name: 'changed' | 'notice' | 'show', handler: (payload: any) => void) => {
    try {
      stops.push(rpc().events.on(name, (event: any) => handler(event?.data ?? event)));
    } catch {}
  };
  on('changed', () => {
    void refresh(ctx.sessions.current());
    for (const id of Object.keys(store.states)) {
      if (id !== ctx.sessions.current()?.id && id !== 'home')
        void refresh(ctx.sessions.list().find((s) => s.id === id) as any);
    }
  });
  void refresh(ctx.sessions.current());

  /** Runs `/am ...` text on the server; keeps the fresh state it returns. */
  const command = async (session: Session, text: string): Promise<CommandAnswer | undefined> => {
    try {
      const result = await rpc().command({ sessionID: session?.id, directory: session?.directory, text });
      apply(session?.id, result);
      return { message: String(result?.message ?? ''), variant: result?.variant ?? 'info' };
    } catch (error) {
      ctx.toast.show?.({ title: 'Auto mode', description: String((error as Error)?.message ?? error) } as any);
      return undefined;
    }
  };

  return {
    ctx,
    store,
    key,
    refresh,
    call,
    command,
    on,
    dispose: () => {
      for (const stop of stops) stop();
    },
  };
}
