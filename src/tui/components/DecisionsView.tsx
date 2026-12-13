import { usePlugin } from '@opencode/plugin/tui';
import { TextAttributes } from '@opentui/core';
import { Show } from 'solid-js';
import { OVERRIDES } from '../../shared/overrides.ts';
import type { Row } from '../../shared/payload.ts';
import { shorten } from '../../shared/records.ts';
import { allowHint, overrideLabel } from '../../shared/view.ts';
import type { App } from '../state.ts';
import { COLOR, ICON, OVERRIDE_COLOR, statusGlyph } from '../theme.ts';

interface Props {
  app: App;
  sessionID: string | undefined;
  list: () => Row[];
  selected: () => number;
  select: (index: number) => void;
  selectedRecord: () => Row | undefined;
  allowedOnly: () => boolean;
  jumpTo: (origin: { action: string; subject: string }) => void;
  dim: (color: unknown) => unknown;
  alikeTools: () => readonly string[];
  scrollRef: (element: any) => void;
}

/** The decisions list on the left, the selected call's details and its allow/check/deny choice on the right. */
export function DecisionsView(props: Props) {
  const ctx = usePlugin();
  return (
    <box flexDirection="row" flexGrow={1} flexBasis={0} minHeight={0} gap={2}>
      <scrollbox ref={props.scrollRef} width="40%" flexShrink={0} minHeight={0}>
        {props.list().map((record, index) => {
          const mark = () => statusGlyph(record, props.app.store.frame);
          const active = () => index === props.selected();
          return (
            <box
              flexDirection="row"
              flexShrink={0}
              backgroundColor={active() ? (COLOR.surface as any) : undefined}
              onMouseUp={() => props.select(index)}
            >
              <text fg={props.dim(mark().color) as any}>{`${mark().glyph} `}</text>
              <text
                fg={
                  props.dim(
                    record.override === 'check'
                      ? ctx.theme.text.base
                      : (OVERRIDE_COLOR[record.override] ?? ctx.theme.text.base),
                  ) as any
                }
              >
                {shorten(record, 44)}
              </text>
            </box>
          );
        })}
        {props.allowedOnly() && (
          <text fg={COLOR.foam as any} attributes={TextAttributes.BOLD}>
            Allowed calls only (a)
          </text>
        )}
        {props.list().length === 0 && (
          <text fg={COLOR.muted as any}>
            {props.allowedOnly() ? 'Nothing allowed this session.' : 'No tool calls in this session yet.'}
          </text>
        )}
      </scrollbox>
      <box flexDirection="column" flexGrow={1} minHeight={0}>
        {/* Keyed: the details only ever see a real record, also when the filter empties the list. */}
        <Show when={props.selectedRecord()} keyed fallback={<text fg={COLOR.muted as any}>Nothing selected.</text>}>
          {(record) => (
            <>
              <text
                flexShrink={0}
                wrapMode="word"
                fg={props.dim(statusGlyph(record, props.app.store.frame).color) as any}
                attributes={TextAttributes.BOLD}
              >
                {record.status === 'reviewing' ? 'Reviewing…' : record.reason || record.status}
              </text>
              <text flexShrink={0} fg={COLOR.muted as any}>
                {`${record.action} · ${record.status} · ${record.source} · ${new Date(record.at).toLocaleTimeString()}`}
              </text>
              <box height={1} flexShrink={0} />
              <scrollbox flexGrow={1} flexBasis={0} minHeight={0}>
                <text fg={ctx.theme.text.base as any}>{record.subject}</text>
              </scrollbox>
              <box height={1} flexShrink={0} border={['top']} borderColor={COLOR.muted as any} marginTop={1} />
              {record.allowedBy && (
                <text flexShrink={0} fg={COLOR.foam as any} onMouseUp={() => props.jumpTo(record.allowedBy!)}>
                  {`${ICON.shield} allowed by: ${shorten(record.allowedBy!, 50)}  (o / click to open)`}
                </text>
              )}
              <box flexDirection="row" flexShrink={0} gap={1}>
                <text fg={COLOR.muted as any}>From now on:</text>
                {OVERRIDES.map((value) => (
                  <text
                    fg={(record.override === value ? OVERRIDE_COLOR[value] : COLOR.muted) as any}
                    attributes={record.override === value ? TextAttributes.BOLD : 0}
                    onMouseUp={() =>
                      void props.app.call('setOverride', props.sessionID, { recordID: record.id, value })
                    }
                  >
                    {record.override === value
                      ? `[${overrideLabel(value, record.action, props.alikeTools())}]`
                      : ` ${overrideLabel(value, record.action, props.alikeTools())} `}
                  </text>
                ))}
              </box>
              <text flexShrink={0} fg={COLOR.muted as any}>
                {allowHint(record.action, props.alikeTools())}
              </text>
            </>
          )}
        </Show>
      </box>
    </box>
  );
}
