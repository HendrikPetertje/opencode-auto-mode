import { usePlugin } from '@opencode/plugin/tui';
import { TextAttributes } from '@opentui/core';
import { createEffect, onCleanup, onMount, on as track } from 'solid-js';
import { emptyCost, formatUsd } from '../../shared/cost.ts';
import { shorten } from '../../shared/records.ts';
import { visibleRecords } from '../../shared/view.ts';
import type { App } from '../state.ts';
import { COLOR, ICON, statusGlyph, yoloStyle } from '../theme.ts';

const SIDEBAR_ROWS = 5;

export function Sidebar(props: { app: App; sessionID?: string }) {
  const { app } = props;
  const ctx = usePlugin();
  // A new chat draws the sidebar before its session exists, and the slot does not pass the new ID; follow the route.
  const sessionID = () => app.currentSession() ?? props.sessionID;
  onMount(() => app.update((draft) => void (draft.sidebars += 1)));
  createEffect(track(sessionID, (id) => void app.refresh(id)));
  onCleanup(() => app.update((draft) => void (draft.sidebars = Math.max(0, draft.sidebars - 1))));
  const state = () => app.store.states[app.key(sessionID())];
  const on = () => state()?.enabled ?? false;
  const rows = () => visibleRecords(state()).slice(0, SIDEBAR_ROWS);
  return (
    <box flexDirection="column" flexShrink={0}>
      <box flexDirection="row" gap={1} onMouseUp={() => app.open(sessionID())}>
        <text fg={(!on() ? COLOR.muted : (state()?.guard ?? 0) > 0 ? COLOR.gold : COLOR.foam) as any}>
          {ICON.shield}
        </text>
        <text fg={(on() ? ctx.theme.text.base : COLOR.muted) as any} attributes={TextAttributes.BOLD}>
          Auto mode
        </text>
        {state()?.yoloEdits && <text fg={(on() ? yoloStyle(state()).color : COLOR.muted) as any}>{ICON.pencil}</text>}
        <text fg={COLOR.muted as any} marginLeft={1}>
          {formatUsd(state()?.cost ?? emptyCost())}
        </text>
      </box>
      {rows().map((record) => {
        const mark = () => statusGlyph(record, app.store.frame);
        return (
          <box flexDirection="row" onMouseUp={() => app.open(sessionID(), record.id)}>
            <text fg={(on() ? mark().color : COLOR.muted) as any}>{`${mark().glyph} `}</text>
            <text fg={COLOR.muted as any}>{shorten(record, 30)}</text>
          </box>
        );
      })}
      <text fg={COLOR.muted as any} onMouseUp={() => app.open(sessionID())}>
        {rows().length === 0 ? 'no tool calls yet' : '… more'}
      </text>
    </box>
  );
}
