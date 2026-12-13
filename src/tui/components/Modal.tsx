import { usePlugin } from '@opencode/plugin/tui';
import { TextAttributes } from '@opentui/core';
import { useTerminalDimensions } from '@opentui/solid';
import { createSignal } from 'solid-js';
import { cycle, DEFAULT_ALIKE_TOOLS } from '../../shared/overrides.ts';
import { allowedOrigins, costDetail, isStepRow, visibleRecords } from '../../shared/view.ts';
import { openLogFolder } from '../logs.ts';
import type { App, View } from '../state.ts';
import { COLOR, ICON, yoloStyle } from '../theme.ts';
import { DecisionsView } from './DecisionsView.tsx';
import { SettingsView } from './SettingsView.tsx';

const MODAL_MARGIN = 2;
/** OpenCode's dialog adds one row of top padding around the plugin's content. */
const DIALOG_CHROME = 1;
const MODAL_MIN = 10;
const YOLO_INACTIVE = 'Auto mode file edit yolo is disabled while the agent is in read-only mode.';

interface Props {
  app: App;
  sessionID: string | undefined;
  recordID?: string;
  view?: View;
}

export function Modal(props: Props) {
  const { app } = props;
  const ctx = usePlugin();
  const dims = useTerminalDimensions();
  // Shrink to keep MODAL_MARGIN rows free above and below the dialog's background.
  const modalHeight = (max: number) =>
    Math.max(MODAL_MIN, Math.min(max, dims().height - 2 * MODAL_MARGIN - DIALOG_CHROME));
  const state = () => app.store.states[app.key(props.sessionID)];
  const [allowedOnly, setAllowedOnly] = createSignal(false);
  const list = () => {
    const all = visibleRecords(state());
    return allowedOnly() ? allowedOrigins(all) : all;
  };
  const [view, setView] = createSignal<View>(props.view ?? 'decisions');
  const toggleView = () => setView((v) => (v === 'settings' ? 'decisions' : 'settings'));
  const initial = Math.max(
    0,
    list().findIndex((r) => r.id === props.recordID),
  );
  // New records are prepended (newest first), so follow the selected record by id instead of its index.
  const [selectedIndex, setSelectedIndex] = createSignal(initial);
  const [selectedId, setSelectedId] = createSignal<string | undefined>(list()[initial]?.id);
  const selected = () => {
    const id = selectedId();
    const found = id === undefined ? -1 : list().findIndex((r) => r.id === id);
    return found === -1 ? selectedIndex() : found;
  };
  const setSelected = (index: number) => {
    setSelectedIndex(index);
    setSelectedId(list()[index]?.id);
  };
  const [row, setRow] = createSignal(0);
  const selectedRecord = () => list()[Math.min(selected(), Math.max(0, list().length - 1))];
  let scroll: { scrollTo(position: number): void } | undefined;
  let settingsScroll: { scrollTo(position: number): void } | undefined;

  /** Selects the call an allow came from: the newest row with that exact command. */
  const jumpTo = (origin: { action: string; subject: string }) => {
    setAllowedOnly(false);
    const index = list().findIndex((r) => r.action === origin.action && r.subject === origin.subject);
    if (index === -1) return;
    setSelected(index);
    scroll?.scrollTo(Math.max(0, index - 8));
  };
  const move = (delta: number) => {
    if (view() === 'settings') {
      const next = Math.max(0, Math.min((state()?.rows.length ?? 1) - 1, row() + delta));
      setRow(next);
      settingsScroll?.scrollTo(Math.max(0, next - 3));
      return;
    }
    const next = Math.max(0, Math.min(list().length - 1, selected() + delta));
    setSelected(next);
    scroll?.scrollTo(Math.max(0, next - 8));
  };
  const sideways = (step: -1 | 1) => {
    if (view() === 'settings') {
      const setting = state()?.rows[row()];
      if (setting && isStepRow(setting))
        void app.call('setSetting', props.sessionID, { key: setting.key, input: step < 0 ? 'left' : 'right' });
      return;
    }
    const record = selectedRecord();
    if (record)
      void app.call('setOverride', props.sessionID, { recordID: record.id, value: cycle(record.override, step) });
  };
  /** space, enter or a click on a settings row: toggle, open the model picker, or run the row's action. */
  const activate = (index: number) => {
    const setting = state()?.rows[index];
    if (!setting) return;
    setRow(index);
    if (setting.key === 'model') void app.pickModel(props.sessionID);
    else if (setting.key === 'resetGuard') void app.call('setSetting', props.sessionID, { key: 'resetGuard' });
    else if (setting.key === 'openLogs') openLogFolder();
    else void app.call('setSetting', props.sessionID, { key: setting.key, input: 'toggle' });
  };
  const toggleEnabled = () => void app.call('setGlobal', props.sessionID, { enabled: !state()?.enabled });
  /** `a` and the footer button: reset the scroll first, so the list never shrinks under a scrolled-down box. */
  const toggleAllowedOnly = () => {
    scroll?.scrollTo(0);
    setSelected(0);
    setView('decisions');
    setAllowedOnly((value) => !value);
    setSelectedId(undefined);
    scroll?.scrollTo(0);
  };
  const toggleYolo = () => {
    const turningOn = !state()?.yoloEdits;
    if (turningOn && state()?.readOnly)
      app.context.ui.toast.show({ variant: 'warning', title: 'Auto mode', message: YOLO_INACTIVE });
    void app.call('setGlobal', props.sessionID, { yoloEdits: turningOn });
  };

  ctx.keymap.layer(() => ({
    mode: 'global',
    priority: 10,
    commands: [
      { bind: 'j', run: () => move(1) },
      { bind: 'k', run: () => move(-1) },
      { bind: 'down', run: () => move(1) },
      { bind: 'up', run: () => move(-1) },
      { bind: 'ctrl+d', run: () => move(10) },
      { bind: 'ctrl+u', run: () => move(-10) },
      { bind: 'g', run: () => move(-100000) },
      { bind: 'shift+g', run: () => move(100000) },
      { bind: 'home', run: () => move(-100000) },
      { bind: 'end', run: () => move(100000) },
      { bind: 'h', run: () => sideways(-1) },
      { bind: 'l', run: () => sideways(1) },
      { bind: 'left', run: () => sideways(-1) },
      { bind: 'right', run: () => sideways(1) },
      { bind: 'space', run: () => (view() === 'settings' ? activate(row()) : false) },
      { bind: 'return', run: () => (view() === 'settings' ? activate(row()) : false) },
      { bind: 'c', run: toggleView },
      { bind: 'y', run: toggleYolo },
      {
        bind: 'o',
        run: () => {
          const origin = view() === 'decisions' ? selectedRecord()?.allowedBy : undefined;
          if (!origin) return false;
          jumpTo(origin);
        },
      },
      {
        bind: 'a',
        run: () => {
          if (view() !== 'decisions') return false;
          toggleAllowedOnly();
        },
      },
      { bind: '-', run: toggleEnabled },
    ],
  }));

  const on = () => state()?.enabled ?? false;
  const dim = (color: unknown) => (on() ? color : COLOR.muted);

  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} height={modalHeight(28)}>
      <box flexDirection="row" flexShrink={0} justifyContent="space-between">
        <box flexDirection="row" gap={1}>
          <text fg={dim(COLOR.foam) as any} attributes={TextAttributes.BOLD}>
            {`${ICON.shield} Auto mode${view() === 'settings' ? ' · settings' : ''}`}
          </text>
          <text fg={COLOR.muted as any}>
            {on() ? (state()?.model ?? 'no reviewer model') : "off: OpenCode's own rules apply"}
          </text>
          {on() && (state()?.guard ?? 0) > 0 && (
            <text fg={COLOR.gold as any}>{`${ICON.guard} on guard · ${state()!.guard} reviews left`}</text>
          )}
        </box>
        <text fg={COLOR.muted as any}>{costDetail(state()?.cost)}</text>
      </box>
      <box height={1} flexShrink={0} border={['top']} borderColor={COLOR.muted as any} />
      {view() === 'settings' ? (
        <SettingsView app={app} state={state} row={row} activate={activate} scrollRef={(el) => (settingsScroll = el)} />
      ) : (
        <DecisionsView
          app={app}
          sessionID={props.sessionID}
          list={list}
          selected={selected}
          select={setSelected}
          selectedRecord={selectedRecord}
          allowedOnly={allowedOnly}
          jumpTo={jumpTo}
          dim={dim}
          alikeTools={() => state()?.alikeTools ?? DEFAULT_ALIKE_TOOLS}
          scrollRef={(el) => (scroll = el)}
        />
      )}
      <box height={1} flexShrink={0} border={['top']} borderColor={COLOR.muted as any} marginTop={1} />
      <text flexShrink={0} wrapMode="word" fg={COLOR.muted as any}>
        {view() === 'settings'
          ? 'esc close · j/k/g/G scroll · space/enter/click select · h/l change'
          : 'esc close · j/k/g/G scroll · h/l toggle mode · a allowed only · o open origin'}
      </text>
      <box flexDirection="row" flexShrink={0} justifyContent="flex-end">
        <box flexDirection="row" flexShrink={0} gap={2}>
          <text fg={(allowedOnly() ? COLOR.foam : COLOR.muted) as any} onMouseUp={toggleAllowedOnly}>
            {`${ICON.filter} filter allowed (a)`}
          </text>
          <text fg={(view() === 'settings' ? COLOR.iris : COLOR.muted) as any} onMouseUp={toggleView}>
            {`${ICON.gear} config (c)`}
          </text>
          <text fg={yoloStyle(state()).color as any} onMouseUp={toggleYolo}>
            {`${ICON.pencil} file yolo ${yoloStyle(state()).label} (y)`}
          </text>
          <text fg={(on() ? COLOR.foam : COLOR.muted) as any} onMouseUp={toggleEnabled}>
            {`${ICON.power} ${on() ? 'ON' : 'OFF'} (-)`}
          </text>
        </box>
      </box>
    </box>
  );
}
