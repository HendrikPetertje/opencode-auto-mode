import ui from '@opencode/ui';
import { parseCommand } from '../shared/commands.ts';
import { emptyCost, formatUsd } from '../shared/cost.ts';
import { isNotice } from '../shared/notice.ts';
import { field } from '../shared/values.ts';
import { createPanel, PANEL_ID } from './panel.ts';
import { type App, createState, type SessionRef } from './state.ts';

/** Builds the state and registers the side panel, header button, start-screen titlebar button and command. */
export function setupApp(ctx: WindowContext) {
  const core = createState(ctx);
  const Layout = ctx.GetService('Layout');
  const Sessions = ctx.GetService('Sessions');
  const Models = ctx.GetService('Models');
  const Dialog = ctx.GetService('Dialog');

  // `open` and `pickModel` need the app, and the modal needs them: build the app first, fill them in after.
  const app = {
    ...core,
    open: () => {},
    pickModel: async () => {},
  } as App;
  const panel = createPanel(app);
  app.open = panel.open;
  app.pickModel = async (session: SessionRef) => {
    const current = app.state(session)?.settings.model;
    const value = await Dialog.SelectAsync({
      title: 'Auto mode reviewer model',
      placeholder: 'Search models',
      value: current,
      options: Models.List().map((m) => ({
        value: `${m.providerId}/${m.modelId}`,
        label: m.name,
        description: `${m.providerId}/${m.modelId}`,
        group: m.providerName ?? m.providerId,
      })),
    });
    if (value) await app.call('setSetting', session, { key: 'model', value });
  };

  const costOf = (session: SessionRef) => formatUsd(app.state(session)?.cost ?? emptyCost());

  // Server messages: a toast (a reply to `/am` only where its session is on screen), and `/am show`.
  core.on('notice', (notice) => {
    if (!isNotice(notice)) return;
    if (notice.scope === 'session' && notice.sessionID !== app.routed()?.id) return;
    app.toast(notice.title, notice.message, notice.variant);
  });
  core.on('show', (event) => {
    const sessionID = field(event, 'sessionID');
    const current = app.routed();
    if (typeof sessionID === 'string' && sessionID === current?.id) app.open(current);
  });

  /** `/auto-mode ...`: nothing or `show` opens the tab, anything else is a command the server runs. */
  const runText = async (text: string) => {
    if (parseCommand(text).kind === 'show') return app.open(app.routed());
    const answer = await app.command(app.routed(), text);
    if (answer?.message) app.toast('Auto mode', answer.message, answer.variant);
  };

  ctx.AddPanel({
    id: PANEL_ID,
    title: 'Auto mode',
    description: 'The latest permission decisions',
    icon: 'shield',
    fallback: true,
    render: panel.render,
  });

  // In a session: next to the context and details buttons in the header. It opens the Auto mode tab in the side region;
  // the tab holds everything: decisions, settings and the footer menus.
  ctx.AddSlot({
    id: 'header',
    at: 'session.header',
    order: -10,
    render: (view, props) => {
      const session = props.sessionId ? { id: props.sessionId, directory: props.directory } : undefined;
      app.ensure(session);
      return view.Memo('header', `${app.version()}:${props.sessionId}`, () => {
        const state = app.state(session);
        const reviewing = state?.records?.some((r) => r.status === 'reviewing') ?? false;
        return reviewing
          ? ui.loader({ size: 16, help: `Auto mode ${costOf(session)}` })
          : ui.iconButton({
              icon: 'shield',
              label: 'Auto mode',
              help: `Auto mode ${costOf(session)}`,
              variant: 'ghost',
              pressed: state?.enabled,
              onPress: () => Layout.OpenPanel(PANEL_ID, { sessionId: props.sessionId }),
            });
      });
    },
  });

  // On the start screen, where there is no session: a titlebar button that switches auto mode on or off.
  // The `iconOnly` option: the start screen's top bar shows only the icons (the text moves into the tooltip).
  const iconOnly = ctx.options.iconOnly === true;
  ctx.AddSlot({
    id: 'home',
    at: 'titlebar.end',
    render: (view, props) => {
      if (props.sessionId || Sessions.Routed()) return null;
      app.ensure(undefined);
      return view.Memo('home', app.version(), () => {
        const on = app.state(undefined)?.enabled ?? false;
        const common = {
          key: 'am-home',
          icon: 'shield',
          size: 'small',
          variant: 'ghost',
          pressed: on,
          help: `Auto mode ${on ? 'on' : 'off'} · click to turn it ${on ? 'off' : 'on'}`,
          onPress: () => void app.call('setGlobal', undefined, { enabled: !on }),
        } as const;
        return iconOnly
          ? ui.iconButton({ ...common, label: 'Auto mode' })
          : ui.button({ ...common, text: `Auto mode ${on ? 'on' : 'off'}` });
      });
    },
  });

  // A key chord (`mod+shift+a`) from the `keybind` option; the TUI's `<leader>` forms have no desktop equivalent.
  const keybind = typeof ctx.options.keybind === 'string' ? ctx.options.keybind : undefined;
  ctx.AddCommand({
    id: 'open',
    title: 'Show auto mode decisions',
    group: 'Auto mode',
    slash: { name: 'auto-mode', arguments: true },
    bind: keybind && !keybind.includes('<leader>') && keybind !== 'none' ? keybind : undefined,
    run: (input?: string) => runText(input ?? ''),
  });
}
