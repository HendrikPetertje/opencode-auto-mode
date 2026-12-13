import { For, Show } from 'solid-js';
import type { Payload } from '../../shared/payload.ts';
import { settingText, settingValue } from '../../shared/view.ts';
import { HOVER, LOG_PATH, MUTED, TONE } from '../theme.ts';

interface Props {
  state: () => Payload | undefined;
  row: () => number;
  activate: (index: number) => void;
}

export function SettingsView(props: Props) {
  return (
    <div style={{ height: 'clamp(220px, calc(100vh - 620px), 520px)', 'overflow-y': 'auto' }}>
      <For each={props.state()?.rows ?? []}>
        {(s, i) => {
          const value = () => settingValue(props.state()!, s);
          return (
            <div
              onClick={() => props.activate(i())}
              style={{
                display: 'flex',
                gap: '12px',
                padding: '4px',
                cursor: 'pointer',
                background: i() === props.row() ? HOVER : 'none',
              }}
            >
              <span style={{ width: '180px' }}>{s.label}</span>
              <span
                style={{
                  'font-weight': 600,
                  color: value() === true ? TONE.allow : value() === false ? MUTED : undefined,
                }}
              >
                {settingText(props.state()!, s, `${LOG_PATH} (click to copy path)`)}
              </span>
            </div>
          );
        }}
      </For>
      <div style={{ color: MUTED, margin: '12px 0' }}>{props.state()?.rows[props.row()]?.description ?? ''}</div>
      <Show when={props.state()?.problem}>
        <div style={{ color: TONE.deny }}>{props.state()!.problem}</div>
      </Show>
      <div style={{ color: MUTED }}>Settings are remembered for this project.</div>
    </div>
  );
}
