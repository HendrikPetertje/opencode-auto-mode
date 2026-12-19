import { isNotice, NOTICE_VARIANTS, type Notice } from '../shared/notice.ts';
import { isPayload, type Payload } from '../shared/payload.ts';
import { field, oneOf } from '../shared/values.ts';

/** The id of the server half's RPC (src/rpc.ts) and the names of its methods. */
export const RPC_ID = 'auto-mode';
export type RpcMethod = 'state' | 'setGlobal' | 'setSetting' | 'setOverride' | 'command';

export type Mode = 'decisions' | 'settings';
/** A session as far as the state needs it: the routed one has a directory, the others in a list only an ID. */
export interface Session {
  id: string;
  directory?: string;
}
export type SessionRef = Session | undefined;

/** What `command` returns: a one-line answer for a toast (empty when there is nothing to say). */
export interface CommandAnswer {
  message: string;
  variant: Notice['variant'];
}

/** Everything the views share: the window context, the per-session state, and the actions on it. */
export interface App {
  ctx: WindowContext;
  state: (session: SessionRef) => Payload | undefined;
  /** Changes whenever anything a view reads changes: put it in a memo's version. */
  version: () => number;
  redraw: () => void;
  ensure: (session: SessionRef) => void;
  refresh: (session: SessionRef) => Promise<void>;
  call: (method: RpcMethod, session: SessionRef, input: Record<string, unknown>) => Promise<void>;
  command: (session: SessionRef, text: string) => Promise<CommandAnswer | undefined>;
  toast: (title: string, description: string, variant?: Notice['variant']) => void;
  open: (session: SessionRef, recordID?: string, mode?: Mode) => void;
  pickModel: (session: SessionRef) => Promise<void>;
  routed: () => SessionRef;
}

const key = (session: SessionRef) => session?.id ?? 'home';

/** The window's current session, as the state wants it. */
const routedSession = (ctx: WindowContext): SessionRef => {
  const session = ctx.GetService('Sessions').Routed();
  return session ? { id: session.id, directory: session.directory } : undefined;
};

/** The first of the places an RPC reply may sit in that is a state payload: the reply itself or a wrapper around it. */
const payloadIn = (reply: unknown): Payload | undefined =>
  [reply, field(reply, 'output'), field(reply, 'data'), field(reply, 'result')].find(isPayload);

/** The RPC wraps an event's payload; the payload may also be the event's data itself. */
const eventPayload = (event: unknown): unknown => {
  const data = field(event, 'data');
  return isNotice(data) || typeof field(data, 'data') === 'undefined' ? data : field(data, 'data');
};

/** The store, the RPC glue and the server's `changed` events. `open` and `pickModel` are filled in by `setupApp`. */
export function createState(ctx: WindowContext) {
  const Server = ctx.GetService('Server');
  const Toast = ctx.GetService('Toast');
  const changed = ctx.CreateSignal();
  const states: Record<string, Payload> = {};
  const known: Record<string, Session> = {};
  const requested = new Set<string>();

  const toast = (title: string, description: string, variant: Notice['variant'] = 'info') =>
    void Toast.Show({
      title,
      description,
      variant: variant === 'error' ? 'error' : variant === 'success' ? 'success' : 'default',
    });

  const rpc = async (method: RpcMethod, session: SessionRef, input: Record<string, unknown> = {}) => {
    const reply = await Server.RpcAsync(RPC_ID, method, {
      sessionID: session?.id,
      directory: session?.directory,
      ...input,
    });
    if (!reply.ok) throw new Error(reply.error ?? `HTTP ${reply.status}`);
    return reply.json;
  };
  const apply = (session: SessionRef, reply: unknown) => {
    const payload = payloadIn(reply);
    if (!payload) return;
    states[key(session)] = payload;
    if (session) known[session.id] = session;
    changed.Fire();
  };
  const refresh = async (session: SessionRef) => {
    try {
      apply(session, await rpc('state', session));
    } catch {
      // The server registers its RPC a moment after start; the next `changed` event retries.
    }
  };
  const ensure = (session: SessionRef) => {
    if (requested.has(key(session))) return;
    requested.add(key(session));
    task.spawn(() => refresh(session));
  };
  const call = async (method: RpcMethod, session: SessionRef, input: Record<string, unknown>) => {
    try {
      apply(session, await rpc(method, session, input));
    } catch (error) {
      toast('Auto mode', String((error as Error)?.message ?? error));
    }
  };
  /** Runs `/am ...` text on the server; keeps the fresh state it returns. */
  const command = async (session: SessionRef, text: string): Promise<CommandAnswer | undefined> => {
    try {
      const reply = await rpc('command', session, { text });
      apply(session, reply);
      const variant = field(payloadIn(reply), 'variant') ?? field(reply, 'variant');
      return {
        message: String(field(payloadIn(reply), 'message') ?? field(reply, 'message') ?? ''),
        variant: oneOf(NOTICE_VARIANTS, variant) ? variant : 'info',
      };
    } catch (error) {
      toast('Auto mode', String((error as Error)?.message ?? error));
      return undefined;
    }
  };

  /** Listens to one of the server's RPC events; the handler gets the event's payload. */
  const on = (name: 'changed' | 'notice' | 'show', handler: (payload: unknown) => void) => {
    const prefix = `rpc.${RPC_ID}.`;
    Server.OnEvent(`${prefix}${name}`).Connect((event) => handler(eventPayload(event)));
  };
  on('changed', () => {
    const current = routedSession(ctx);
    void refresh(current);
    for (const id of Object.keys(states)) if (id !== current?.id && id !== 'home') void refresh(known[id] ?? { id });
  });
  ctx.GetService('Sessions').RoutedChanged.Connect(() => ensure(routedSession(ctx)));
  ensure(routedSession(ctx));

  return {
    ctx,
    changed,
    state: (session: SessionRef) => states[key(session)],
    version: () => changed.Version(),
    redraw: () => changed.Fire(),
    ensure,
    refresh,
    call,
    command,
    toast,
    on,
    routed: () => routedSession(ctx),
  };
}
