import { createEffect, on as track } from 'solid-js';
import type { App } from '../state.ts';
import { COLOR, ICON, SPINNER } from '../theme.ts';

/** Shown when the sidebar is hidden (and on the home screen, which has none). */
export function FooterIcon(props: { app: App; sessionID?: string }) {
  const { app } = props;
  const sessionID = () => app.currentSession() ?? props.sessionID;
  createEffect(track(sessionID, (id) => void app.refresh(id)));
  const state = () => app.store.states[app.key(sessionID())];
  const reviewing = () => state()?.records?.some((r) => r.status === 'reviewing') ?? false;
  return app.store.sidebars > 0 ? null : (
    <box flexDirection="row" flexShrink={0} onMouseUp={() => app.open(sessionID())}>
      <text
        fg={
          (!state()?.enabled ? COLOR.muted : reviewing() || (state()?.guard ?? 0) > 0 ? COLOR.gold : COLOR.foam) as any
        }
      >
        {reviewing() && state()?.enabled ? SPINNER[app.store.frame % SPINNER.length] : ICON.shield}
      </text>
    </box>
  );
}
