import { TextAttributes } from '@opentui/core';
import { createEffect, on as track } from 'solid-js';
import type { App } from '../state.ts';
import { COLOR, ICON } from '../theme.ts';

// OpenCode's permission prompt does not show the request's `message`; auto mode's reason for asking lives there.
export function AskReason(props: { app: App; sessionID: string }) {
  const data = props.app.context.data;
  const sessionID = () => props.app.currentSession() ?? props.sessionID;
  createEffect(
    track(sessionID, (id) => {
      for (const member of data.session.family(id)) void data.session.permission.sync(member).catch(() => {});
    }),
  );
  const reasons = () =>
    data.session
      .family(sessionID())
      .flatMap((member) => data.session.permission.list(member) ?? [])
      .map((request: any) => (typeof request.message === 'string' ? request.message : ''))
      .filter((message) => message.startsWith('auto-mode'))
      .map((message) => message.replace(/^auto-mode:\s*/, ''));
  return (
    <box flexDirection="column" flexShrink={0}>
      {reasons().length > 0 && (
        <box
          flexDirection="column"
          border={['left']}
          borderColor={COLOR.gold as any}
          backgroundColor={COLOR.surface as any}
          paddingLeft={1}
          paddingRight={1}
        >
          <box flexDirection="row" gap={1}>
            <text fg={COLOR.gold as any}>{ICON.shield}</text>
            <text fg={COLOR.gold as any} attributes={TextAttributes.BOLD}>
              Auto mode wants you to decide
            </text>
          </box>
          {reasons().map((reason) => (
            <text fg={COLOR.muted as any}>{reason}</text>
          ))}
        </box>
      )}
    </box>
  );
}
