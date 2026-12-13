import { createSignal, onCleanup } from 'solid-js';
import { cycle, DEFAULT_ALIKE_TOOLS } from '../../shared/overrides.ts';
import { allowedOrigins, costDetail, isStepRow, visibleRecords } from '../../shared/view.ts';
import type { App, Session, View } from '../state.ts';
import { LOG_PATH } from '../theme.ts';
import { DecisionsView } from './DecisionsView.tsx';
import { SettingsView } from './SettingsView.tsx';

interface Props {
  app: App;
  session: Session;
  recordID?: string;
  view: View;
  close: () => void;
}

export function Modal(props: Props) {
  const { app } = props;
  const ui = app.ctx.ui;
  const state = () => app.store.states[app.key(props.session)];
  const [view, setView] = createSignal(props.view);
  const [allowedOnly, setAllowedOnly] = createSignal(false);
  const [selectedId, setSelectedId] = createSignal<string | undefined>(props.recordID);
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [row, setRow] = createSignal(0);

  const list = () => {
    const all = visibleRecords(state());
    return allowedOnly() ? allowedOrigins(all) : all;
  };
  const selected = () => {
    const id = selectedId();
    const found = id === undefined ? -1 : list().findIndex((r) => r.id === id);
    return found === -1 ? selectedIndex() : found;
  };
  const record = () => list()[Math.min(selected(), Math.max(0, list().length - 1))];
  const select = (i: number) => {
    setSelectedIndex(i);
    setSelectedId(list()[i]?.id);
  };
  const alike = () => state()?.alikeTools ?? DEFAULT_ALIKE_TOOLS;
  const on = () => state()?.enabled ?? false;
  const toggleView = () => setView((v) => (v === 'settings' ? 'decisions' : 'settings'));

  const move = (d: number) => {
    if (view() === 'settings') return setRow(Math.max(0, Math.min((state()?.rows.length ?? 1) - 1, row() + d)));
    select(Math.max(0, Math.min(list().length - 1, selected() + d)));
  };
  const sideways = (step: -1 | 1) => {
    if (view() === 'settings') {
      const s = state()?.rows[row()];
      if (s && isStepRow(s))
        void app.call('setSetting', props.session, { key: s.key, input: step < 0 ? 'left' : 'right' });
      return;
    }
    const r = record();
    if (r) void app.call('setOverride', props.session, { recordID: r.id, value: cycle(r.override, step) });
  };
  const activate = (i: number) => {
    const s = state()?.rows[i];
    if (!s) return;
    setRow(i);
    if (s.key === 'model') {
      props.close();
      void app.pickModel(props.session);
    } else if (s.key === 'resetGuard') void app.call('setSetting', props.session, { key: 'resetGuard' });
    else if (s.key === 'openLogs') void app.ctx.system.copy(LOG_PATH);
    else void app.call('setSetting', props.session, { key: s.key, input: 'toggle' });
  };
  const toggleAllowed = () => {
    setView('decisions');
    setAllowedOnly((v) => !v);
    setSelectedId(undefined);
    setSelectedIndex(0);
  };
  const jumpTo = (o: { action: string; subject: string }) => {
    setAllowedOnly(false);
    const i = list().findIndex((r) => r.action === o.action && r.subject === o.subject);
    if (i !== -1) select(i);
  };
  const jumpToOrigin = () => {
    const origin = record()?.allowedBy;
    if (origin) jumpTo(origin);
  };
  const toggleEnabled = () => void app.call('setGlobal', props.session, { enabled: !on() });
  const toggleYolo = () => void app.call('setGlobal', props.session, { yoloEdits: !state()?.yoloEdits });

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) {
      if (e.ctrlKey && e.key === 'd') move(10);
      else if (e.ctrlKey && e.key === 'u') move(-10);
      else return;
      return e.preventDefault();
    }
    const settings = view() === 'settings';
    const k = e.key;
    if (k === 'j' || k === 'ArrowDown') move(1);
    else if (k === 'k' || k === 'ArrowUp') move(-1);
    else if (k === 'g' || k === 'Home') move(-100000);
    else if (k === 'G' || k === 'End') move(100000);
    else if (k === 'h' || k === 'ArrowLeft') sideways(-1);
    else if (k === 'l' || k === 'ArrowRight') sideways(1);
    else if (k === ' ' || k === 'Enter') {
      if (!settings) return;
      activate(row());
    } else if (k === 'c') toggleView();
    else if (k === 'y') toggleYolo();
    else if (k === '-') toggleEnabled();
    else if (k === 'a' && !settings) toggleAllowed();
    else if (k === 'o' && !settings && record()?.allowedBy) jumpToOrigin();
    else return;
    e.preventDefault();
  };

  // On the document, so keys keep working after a click on a footer button or the menu moved focus away.
  const onDocKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [role="menu"], [role="listbox"], [contenteditable="true"]')) return;
    onKey(e);
  };
  document.addEventListener('keydown', onDocKey);
  onCleanup(() => document.removeEventListener('keydown', onDocKey));

  const onGuard = () => (state()?.guard ?? 0) > 0 && on();
  const description = () =>
    `${on() ? (state()?.model ?? 'no reviewer model') : "off: OpenCode's own rules apply"}${
      onGuard() ? ` · on guard · ${state()?.guard ?? 0} reviews left` : ''
    } · ${costDetail(state()?.cost)}`;

  return (
    <ui.Dialog
      size="x-large"
      title={`Auto mode${view() === 'settings' ? ' · settings' : ''}`}
      description={description()}
      footer={
        <div style={{ display: 'flex', 'flex-direction': 'column', gap: '8px', width: '100%' }}>
          <div style={{ display: 'flex', gap: '8px', 'justify-content': 'flex-end', 'align-items': 'center' }}>
            <ui.Menu
              label="more"
              trigger="button"
              icon="menu"
              placement="top-end"
              items={[
                { label: 'Close', keys: ['esc'], onSelect: () => props.close() },
                { label: 'Filter allowed only', keys: ['a'], onSelect: toggleAllowed },
                {
                  label: 'Open origin of an allow',
                  keys: ['o'],
                  disabled: !record()?.allowedBy,
                  onSelect: jumpToOrigin,
                },
                { label: 'Config', keys: ['c'], onSelect: toggleView },
                { label: 'File yolo', keys: ['y'], onSelect: toggleYolo },
                { label: 'Auto mode on/off', keys: ['-'], onSelect: toggleEnabled },
                { type: 'separator' },
                { label: 'Move down / up', keys: ['j', 'k'], disabled: true, onSelect: () => {} },
                { label: 'Top / bottom', keys: ['g', 'G'], disabled: true, onSelect: () => {} },
                { label: 'Page down / up', keys: ['ctrl', 'd', 'u'], disabled: true, onSelect: () => {} },
                { label: 'Change mode / value', keys: ['h', 'l'], disabled: true, onSelect: () => {} },
                { label: 'Select in settings', keys: ['space', 'enter'], disabled: true, onSelect: () => {} },
              ]}
            />
            <ui.Button variant={on() ? 'contrast' : 'ghost'} size="normal" onClick={toggleEnabled}>
              {`${on() ? 'ON' : 'OFF'} (-)`}
            </ui.Button>
          </div>
        </div>
      }
    >
      <div style={{ outline: 'none', overflow: 'hidden' }}>
        {view() === 'settings' ? (
          <SettingsView state={state} row={row} activate={activate} />
        ) : (
          <DecisionsView
            app={app}
            session={props.session}
            list={list}
            selected={selected}
            select={select}
            record={record}
            allowedOnly={allowedOnly}
            jumpTo={jumpTo}
            alike={alike}
          />
        )}
      </div>
    </ui.Dialog>
  );
}
