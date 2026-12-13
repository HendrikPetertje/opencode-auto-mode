import { For, Show } from 'solid-js';
import { OVERRIDES } from '../../shared/overrides.ts';
import type { Row } from '../../shared/payload.ts';
import { shorten } from '../../shared/records.ts';
import { allowHint, overrideLabel } from '../../shared/view.ts';
import type { App, Session } from '../state.ts';
import { glyph, HOVER, MUTED, TONE } from '../theme.ts';

interface Props {
  app: App;
  session: Session;
  list: () => Row[];
  selected: () => number;
  select: (index: number) => void;
  record: () => Row | undefined;
  allowedOnly: () => boolean;
  jumpTo: (origin: { action: string; subject: string }) => void;
  alike: () => readonly string[];
}

const muted = { color: MUTED } as const;

/** The decisions list on the left, the selected call's details and its allow/check/deny choice on the right. */
export function DecisionsView(props: Props) {
  const ui = props.app.ctx.ui;

  const Controls = (r: Row) => (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '6px', 'flex-shrink': 0 }}>
      <Show when={r.allowedBy}>
        {(allowedBy) => (
          <div style={{ color: TONE.allow, cursor: 'pointer' }} onClick={() => props.jumpTo(allowedBy())}>
            {`allowed by: ${shorten(allowedBy(), 50)} (o / click to open)`}
          </div>
        )}
      </Show>
      <div style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}>
        <span style={muted}>From now on:</span>
        <For each={OVERRIDES}>
          {(v) => (
            <ui.Button
              size="small"
              variant={r.override === v ? 'contrast' : 'ghost'}
              onClick={() => void props.app.call('setOverride', props.session, { recordID: r.id, value: v })}
            >
              {overrideLabel(v, r.action, props.alike())}
            </ui.Button>
          )}
        </For>
      </div>
      <div style={muted}>{allowHint(r.action, props.alike())}</div>
    </div>
  );

  return (
    <div
      style={{ display: 'flex', gap: '16px', height: 'clamp(220px, calc(100vh - 620px), 520px)', 'min-height': '0' }}
    >
      <div style={{ width: '40%', 'overflow-y': 'auto', 'flex-shrink': 0 }}>
        <For each={props.list()}>
          {(r, i) => (
            <div
              onClick={() => props.select(i())}
              style={{
                cursor: 'pointer',
                padding: '2px 4px',
                'white-space': 'nowrap',
                overflow: 'hidden',
                'text-overflow': 'ellipsis',
                background: i() === props.selected() ? HOVER : 'none',
              }}
            >
              <span style={{ color: glyph(r).color }}>{glyph(r).text} </span>
              <span
                style={{ color: r.override === 'deny' ? TONE.deny : r.override === 'allow' ? TONE.allow : undefined }}
              >
                {shorten(r, 44)}
              </span>
            </div>
          )}
        </For>
        <Show when={props.allowedOnly()}>
          <div style={{ color: TONE.allow, 'font-weight': 600 }}>Allowed calls only (a)</div>
        </Show>
        <Show when={props.list().length === 0}>
          <div style={muted}>
            {props.allowedOnly() ? 'Nothing allowed this session.' : 'No tool calls in this session yet.'}
          </div>
        </Show>
      </div>
      <div style={{ flex: 1, display: 'flex', 'flex-direction': 'column', 'min-width': '0' }}>
        <Show when={props.record()} keyed fallback={<div style={muted}>Nothing selected.</div>}>
          {(r) => (
            <>
              <div style={{ color: glyph(r).color, 'font-weight': 600 }}>
                {r.status === 'reviewing' ? 'Reviewing…' : r.reason || r.status}
              </div>
              <div
                style={muted}
              >{`${r.action} · ${r.status} · ${r.source} · ${new Date(r.at).toLocaleTimeString()}`}</div>
              <pre
                style={{
                  flex: 1,
                  'min-height': '0',
                  'overflow-y': 'auto',
                  'white-space': 'pre-wrap',
                  'word-break': 'break-all',
                  margin: '8px 0',
                }}
              >
                {r.subject}
              </pre>
              {Controls(r)}
            </>
          )}
        </Show>
      </div>
    </div>
  );
}
