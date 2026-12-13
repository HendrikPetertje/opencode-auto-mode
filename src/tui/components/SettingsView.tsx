import { usePlugin } from '@opencode/plugin/tui';
import { TextAttributes } from '@opentui/core';
import type { Payload } from '../../shared/payload.ts';
import { settingText, settingValue } from '../../shared/view.ts';
import { logFolderLabel } from '../logs.ts';
import type { App } from '../state.ts';
import { COLOR, ICON } from '../theme.ts';
import { ModelMatch } from './ModelMatch.tsx';

interface Props {
  app: App;
  state: () => Payload | undefined;
  row: () => number;
  activate: (index: number) => void;
  scrollRef: (element: any) => void;
}

export function SettingsView(props: Props) {
  const ctx = usePlugin();
  return (
    <scrollbox ref={props.scrollRef} flexGrow={1} flexBasis={0} minHeight={0}>
      {(props.state()?.rows ?? []).map((setting, index) => {
        const value = () => settingValue(props.state()!, setting);
        const guard = () => props.state()?.guard ?? 0;
        const color = () => {
          if (setting.key === 'resetGuard') return guard() > 0 ? COLOR.gold : COLOR.muted;
          if (setting.key === 'openLogs') return COLOR.iris;
          return typeof value() === 'boolean' ? (value() ? COLOR.foam : COLOR.muted) : COLOR.gold;
        };
        return (
          <box
            flexDirection="row"
            flexShrink={0}
            gap={1}
            backgroundColor={index === props.row() ? (COLOR.surface as any) : undefined}
            onMouseUp={() => props.activate(index)}
          >
            <text fg={COLOR.iris as any}>{ICON[setting.icon]}</text>
            <text fg={ctx.theme.text.base as any} width={22}>
              {setting.label}
            </text>
            <text fg={color() as any} attributes={TextAttributes.BOLD}>
              {settingText(props.state()!, setting, logFolderLabel())}
            </text>
          </box>
        );
      })}
      <box height={1} flexShrink={0} />
      <text fg={COLOR.muted as any}>{props.state()?.rows[props.row()]?.description ?? ''}</text>
      <box height={1} flexShrink={0} />
      <ModelMatch app={props.app} model={props.state()?.model ?? null} />
      {props.state()?.problem && <text fg={COLOR.love as any}>{props.state()!.problem}</text>}
      <text fg={COLOR.muted as any}>Settings are remembered for this project.</text>
    </scrollbox>
  );
}
