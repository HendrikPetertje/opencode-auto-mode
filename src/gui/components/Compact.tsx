import { createEffect, createSignal, For, Show, on as track } from 'solid-js';
import { emptyCost, formatUsd } from '../../shared/cost.ts';
import { DEFAULT_ALIKE_TOOLS } from '../../shared/overrides.ts';
import { shorten } from '../../shared/records.ts';
import { visibleRecords } from '../../shared/view.ts';
import type { App, Session } from '../state.ts';
import { glyph, MUTED, TONE } from '../theme.ts';
import { RecordMenu } from './RecordMenu.tsx';

/** The side-panel tab: the latest decisions, with a strip of status and buttons at the bottom. */
export function Compact(props: { app: App; session: Session }) {
  const { app } = props;
  const { ctx } = app;
  const ui = ctx.ui;
  createEffect(
    track(
      () => props.session?.id,
      () => void app.refresh(props.session),
    ),
  );
  const state = () => app.store.states[app.key(props.session)];
  const on = () => state()?.enabled ?? false;
  const rows = () => visibleRecords(state());
  const reviewing = () => state()?.records?.some((r) => r.status === 'reviewing') ?? false;
  const onGuard = () => (state()?.guard ?? 0) > 0;
  // The right-click menu follows the record by id, so it shows the live choice and disappears if the record is gone.
  const [menu, setMenu] = createSignal<{ id: string; x: number; y: number } | undefined>();
  const openMenu = () => {
    const at = menu();
    const record = at && state()?.records.find((r) => r.id === at.id);
    return at && record ? { ...at, record } : undefined;
  };
  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', height: '100%', 'min-height': '0' }}>
      <div style={{ flex: 1, 'min-height': '0', 'overflow-y': 'auto', padding: '0 12px' }}>
        <For each={rows()}>
          {(r) => (
            <div
              style={{
                cursor: 'pointer',
                'white-space': 'nowrap',
                overflow: 'hidden',
                'text-overflow': 'ellipsis',
                padding: '2px 0',
              }}
              onClick={() => app.open(props.session, r.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ id: r.id, x: event.clientX, y: event.clientY });
              }}
            >
              <span style={{ color: on() ? glyph(r).color : MUTED }}>{glyph(r).text} </span>
              <span style={{ color: r.override === 'deny' ? TONE.deny : r.override === 'allow' ? TONE.allow : MUTED }}>
                {shorten(r, 80)}
              </span>
            </div>
          )}
        </For>
        <Show when={rows().length === 0}>
          <div style={{ color: MUTED }}>no tool calls yet</div>
        </Show>
      </div>
      <div
        style={{
          'container-type': 'inline-size',
          display: 'flex',
          gap: '8px',
          'align-items': 'center',
          padding: '8px 12px',
          'border-top': '1px solid var(--border-weak-base, rgba(128,128,128,.25))',
          'flex-shrink': 0,
        }}
      >
        <style>{'@container (max-width: 380px) { .am-label { display: none; } }'}</style>
        <div style={{ display: 'flex', gap: '8px', 'align-items': 'center', 'min-width': '0' }}>
          <ui.Tooltip
            value={
              on()
                ? onGuard()
                  ? `Auto mode on guard · ${state()?.guard ?? 0} reviews left`
                  : 'Auto mode on'
                : 'Auto mode off'
            }
          >
            <span
              style={{
                display: 'inline-flex',
                'align-items': 'center',
                color: !on() ? MUTED : onGuard() ? TONE.ask : undefined,
              }}
            >
              <Show when={reviewing()} fallback={<ui.Icon name={ctx.icons.shield} size="small" />}>
                <ui.Loader size="small" />
              </Show>
            </span>
          </ui.Tooltip>
          <Show when={state()?.yoloEdits}>
            <ui.Tooltip value="File yolo">
              <span>✎</span>
            </ui.Tooltip>
          </Show>
          <span style={{ color: MUTED, 'white-space': 'nowrap' }}>{formatUsd(state()?.cost ?? emptyCost())}</span>
        </div>
        <div style={{ display: 'flex', gap: '8px', 'align-items': 'center', 'margin-left': 'auto', 'flex-shrink': 0 }}>
          <ui.Tooltip value="Open details">
            <ui.Button variant="ghost" size="small" icon="menu" onClick={() => app.open(props.session)}>
              <span class="am-label">open details</span>
            </ui.Button>
          </ui.Tooltip>
          <ui.Tooltip value="Settings">
            <ui.Button
              variant="ghost"
              size="small"
              icon="settings-gear"
              onClick={() => app.open(props.session, undefined, 'settings')}
            >
              <span class="am-label">settings</span>
            </ui.Button>
          </ui.Tooltip>
          <ui.Button
            variant={on() ? 'contrast' : 'ghost'}
            size="small"
            onClick={() => void app.call('setGlobal', props.session, { enabled: !on() })}
          >
            {on() ? 'ON' : 'OFF'}
          </ui.Button>
        </div>
      </div>
      <Show when={openMenu()}>
        {(open) => (
          <RecordMenu
            record={open().record}
            x={open().x}
            y={open().y}
            alike={state()?.alikeTools ?? DEFAULT_ALIKE_TOOLS}
            onPick={(value) => {
              setMenu(undefined);
              void app.call('setOverride', props.session, { recordID: open().record.id, value });
            }}
            onClose={() => setMenu(undefined)}
          />
        )}
      </Show>
    </div>
  );
}
