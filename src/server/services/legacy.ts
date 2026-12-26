import { logError } from '../../utils/log.ts';
import type { Server } from '../context.ts';
import { processState } from '../repositories/process-state.ts';

// TODO(remove after 2027-01-23): the whole file goes with the `review: "all"` alias (see isLegacyReview).

/** Gives a client time to subscribe after its first `state` call before the toast goes out. */
const DELAY_MS = 2000;

/**
 * `review: "all"` in the plugin options was renamed to `"auto"`. It still works, but the user should fix the config:
 * one warning toast per process, sent whatever the toast channel setting says, because it is a config problem.
 */
export function announceLegacyReview(s: Server) {
  const state = processState();
  if (!s.options.legacyReview || state.legacyNotice) return;
  state.legacyNotice = true;
  const message =
    'The auto-mode option review: "all" was renamed to "auto". It still works for now; change it in opencode.jsonc.';
  logError(`auto-mode: ${message}`);
  setTimeout(
    () =>
      s.notifier.notice({
        id: 'auto-mode:legacy-review',
        scope: 'any',
        title: 'Update your auto-mode config',
        message,
        variant: 'warning',
      }),
    DELAY_MS,
  );
}
