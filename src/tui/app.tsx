import { parseCommand } from '../shared/commands.ts';
import { isNotice } from '../shared/notice.ts';
import { field } from '../shared/values.ts';
import { AskReason } from './components/AskReason.tsx';
import { FooterIcon } from './components/FooterIcon.tsx';
import { Modal } from './components/Modal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { type App, type Context, createState, type View } from './state.ts';

/** Builds the state, registers the sidebar, footer, permission-reason slots and the open command. Returns the cleanup. */
export function setupApp(context: Context) {
  const state = createState(context);

  const open = (sessionID: string | undefined, recordID?: string, view: View = 'decisions') => {
    void state.refresh(sessionID);
    context.ui.dialog.show(() => <Modal app={app} sessionID={sessionID} recordID={recordID} view={view} />);
    context.ui.dialog.set({ size: 'xlarge', centered: true });
  };

  /** OpenCode's own select dialog replaces the modal; the modal reopens on the settings view afterwards. */
  const pickModel = async (sessionID: string | undefined) => {
    let models = context.data.location.model.list() ?? [];
    if (models.length === 0) {
      await context.data.location.model.sync().catch(() => {});
      models = context.data.location.model.list() ?? [];
    }
    const current = state.store.states[state.key(sessionID)]?.settings.model;
    const value = await context.ui.dialog.select<string>({
      title: 'Auto mode reviewer model',
      placeholder: 'Search models',
      current,
      options: models
        .filter((model) => !model.type || model.type === 'chat' || model.type === 'language')
        .map((model) => ({
          title: model.name ?? model.modelID,
          value: `${model.providerID}/${model.modelID}`,
          description: `${model.providerID}/${model.modelID}`,
          category: model.providerID,
        })),
    });
    if (value) await state.call('setSetting', sessionID, { key: 'model', value });
    open(sessionID, undefined, 'settings');
  };

  const app: App = { ...state, open, pickModel };

  // Server messages: a toast (a reply to `/am` only where its session is on screen), and `/am show`.
  state.on('notice', (notice) => {
    if (!isNotice(notice)) return;
    if (notice.scope === 'session' && notice.sessionID !== state.currentSession()) return;
    context.ui.toast.show({
      title: notice.title,
      message: notice.message,
      variant: notice.variant,
      sessionID: notice.sessionID,
    });
  });
  state.on('show', (event) => {
    const sessionID = field(event, 'sessionID');
    if (typeof sessionID === 'string' && sessionID === state.currentSession()) open(sessionID);
  });

  /** `/auto-mode ...`: nothing or `show` opens the modal, anything else is a command the server runs. */
  const runText = async (text: string) => {
    if (parseCommand(text).kind === 'show') return open(state.currentSession());
    const answer = await state.command(state.currentSession(), text);
    if (answer?.message)
      context.ui.toast.show({ title: 'Auto mode', message: answer.message, variant: answer.variant });
  };

  const stopSidebar = context.ui.slot({
    append: 'sidebar.content',
    render: (input) => <Sidebar app={app} sessionID={input.sessionID} />,
  });
  const stopFooter = context.ui.slot({
    append: 'prompt.footer.status',
    render: () => {
      const route = context.ui.router.current();
      if (route?.type === 'session') return <FooterIcon app={app} sessionID={route.sessionID} />;
      // A new chat has no sidebar yet, so the footer is the only place for the icon.
      return route?.type === 'home' ? <FooterIcon app={app} /> : null;
    },
  });
  const stopAskReason = context.ui.slot({
    prepend: 'session.composer.top',
    render: (input) => <AskReason app={app} sessionID={input.sessionID} />,
  });

  context.keymap.layer(() => ({
    mode: 'global',
    commands: [
      {
        id: 'auto-mode.open',
        title: 'Show auto mode decisions',
        group: 'Auto mode',
        bind: state.store.keybind,
        palette: true,
        slash: { name: 'auto-mode', arguments: true },
        run: (input?: string) => runText(typeof input === 'string' ? input : ''),
      },
    ],
    bindings: ['auto-mode.open'],
  }));

  return () => {
    state.dispose();
    stopSidebar?.();
    stopFooter?.();
    stopAskReason?.();
  };
}
