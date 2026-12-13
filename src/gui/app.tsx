import { Command, MenuItem, Panel, type PanelTab, Slot, TitlebarItem } from '@opencode/plugin/gui';
import { createEffect, on as track } from 'solid-js';
import { emptyCost, formatUsd } from '../shared/cost.ts';
import { Compact } from './components/Compact.tsx';
import { Modal } from './components/Modal.tsx';
import type { Ctx } from './declarations.ts';
import { installLeader } from './leader.ts';
import { type App, createState, type Session, type View } from './state.ts';

/** Builds the state and registers the side panel, header button, titlebar item, command and keybind. Returns the cleanup. */
export function setupApp(ctx: Ctx) {
  const state = createState(ctx);

  const open = (session: Session, recordID?: string, view: View = 'decisions') => {
    void state.refresh(session);
    ctx.dialogs.open((dialog) => (
      <Modal app={app} session={session} recordID={recordID} view={view} close={dialog.close} />
    ));
  };

  const pickModel = async (session: Session) => {
    let models: any[] = [];
    try {
      const res: any = await (ctx.client as any).model.list({
        location: session ? { directory: session.directory } : undefined,
      });
      models = res?.data ?? res ?? [];
    } catch {}
    const value = await ctx.dialogs.select<string>({
      title: 'Auto mode reviewer model',
      placeholder: 'Search models',
      current: state.store.states[state.key(session)]?.settings.model,
      options: models
        .filter((m) => !m.type || m.type === 'chat' || m.type === 'language')
        .map((m) => ({
          title: m.name ?? m.modelID,
          value: `${m.providerID}/${m.modelID}`,
          description: `${m.providerID}/${m.modelID}`,
          group: m.providerID,
        })),
    });
    if (value) await state.call('setSetting', session, { key: 'model', value });
    open(session, undefined, 'settings');
  };

  const app: App = { ...state, open, pickModel };
  const costOf = (session: Session) => formatUsd(state.store.states[state.key(session)]?.cost ?? emptyCost());

  const tab: PanelTab = {
    id: 'decisions',
    get title() {
      return 'Auto mode';
    },
    closable: 'compact',
    fallback: true,
  };
  ctx.add(Panel, {
    id: 'decisions',
    region: 'side',
    list: (input) => (input.open.includes('decisions') ? [tab] : []),
    render: (props) => <Compact app={app} session={props.session} />,
  });

  ctx.add(MenuItem, (): MenuItem => {
    const session = ctx.sessions.current();
    return {
      menu: 'session.panel',
      id: 'decisions',
      title: 'Auto mode',
      icon: ctx.icons.shield,
      description: costOf(session),
      opened: !!session && ctx.layout.state(`${ctx.id}:decisions`, session) !== 'closed',
      run: () => {
        if (session) ctx.layout.open(`${ctx.id}:decisions`, session);
      },
    };
  });

  // In a session: next to the context and details buttons in the header. It opens the Auto mode tab in the side region
  // (the native view); the tab's heading and buttons lead on to the modal.
  ctx.add(Slot, {
    at: 'session.header',
    order: -10,
    render: (input) => {
      createEffect(
        track(
          () => input.session.id,
          () => void state.refresh(input.session),
        ),
      );
      const current = () => state.store.states[state.key(input.session)];
      const reviewing = () => current()?.records?.some((r) => r.status === 'reviewing') ?? false;
      return (
        <ctx.ui.Tooltip value={`Auto mode ${costOf(input.session)}`}>
          <ctx.ui.IconButton
            icon={ctx.icons.shield}
            label="Auto mode"
            variant="ghost"
            busy={reviewing()}
            pressed={current()?.enabled}
            onClick={() => ctx.layout.open(`${ctx.id}:decisions`, input.session)}
          />
        </ctx.ui.Tooltip>
      );
    },
  });

  // On the start screen, where there is no session.
  ctx.add(TitlebarItem, (): TitlebarItem | undefined => {
    if (ctx.sessions.current()) return undefined;
    const current = state.store.states[state.key(ctx.sessions.current())];
    return {
      id: 'auto-mode',
      label: `Auto mode ${costOf(undefined)}`,
      icon: ctx.icons.shield,
      pressed: current?.enabled,
      run: () => open(ctx.sessions.current()),
    };
  });

  ctx.add(Command, () => ({
    id: 'open',
    title: 'Show auto mode decisions',
    group: 'Auto mode',
    slash: { name: 'auto-mode' },
    run: () => open(ctx.sessions.current()),
  }));

  // The TUI's `<leader>d` (the `keybind` option, `leader` for the leader chord; default ctrl+o).
  const offKeys = installLeader(ctx.options.leader as string | undefined, [
    {
      bind: typeof ctx.options.keybind === 'string' ? ctx.options.keybind : '<leader>d',
      run: () => open(ctx.sessions.current()),
    },
  ]);

  return () => {
    state.dispose();
    offKeys();
  };
}
