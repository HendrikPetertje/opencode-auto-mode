import type { Notice } from '../../shared/notice.ts';
import type { CallRecord } from '../../shared/records.ts';
import { logError } from '../../utils/log.ts';
import type { Server } from '../context.ts';
import { askNotice, blockNotice } from '../notices.ts';

/** Push ids we sent, so a phone's notification can be cleared once the question is answered. */
const pushed = new Set<string>();
const pushId = (record: CallRecord) => `auto-mode:${record.id}`;

/**
 * Tells you what auto mode did, through the channels you turned on: a toast (TUI and desktop, via the RPC) and a push
 * notification (your phones). Never throws and never waits: a failing notification must not touch the decision.
 */
function send(
  s: Server,
  record: CallRecord,
  notice: { title: string; message: string },
  variant: Notice['variant'],
  attention: boolean,
) {
  const { notifyToast, notifyPush } = s.settings.global;
  if (notifyToast) {
    s.notifier.notice({ id: pushId(record), scope: 'any', sessionID: record.rootID, variant, ...notice });
  }
  const push = (s.ctx as any).experimental?.push;
  if (notifyPush && typeof push?.send === 'function') {
    pushed.add(pushId(record));
    void Promise.resolve(
      push.send({ id: pushId(record), sessionID: record.rootID, title: notice.title, body: notice.message, attention }),
    ).catch((error: unknown) => logError('push notification', error));
  }
}

/** The call is yours to decide: the reason, and the vigilance reminder when a backstop put the session on guard. */
export function notifyAsk(s: Server, record: CallRecord, reason: string) {
  send(s, record, askNotice(record, reason, s.records.guard(record.rootID).remaining), 'warning', true);
}

/** Auto mode blocked the call: what and why, plus the reminder that vigilance mode is on. */
export function notifyBlock(s: Server, record: CallRecord, reason: string) {
  send(s, record, blockNotice(record, reason, s.records.guard(record.rootID).remaining), 'error', false);
}

/** The question was answered: take the notification off the phones that still show it. */
export function clearPushFor(s: Server, record: CallRecord) {
  const id = pushId(record);
  const push = (s.ctx as any).experimental?.push;
  if (!pushed.delete(id) || typeof push?.clear !== 'function') return;
  void Promise.resolve(push.clear([id])).catch((error: unknown) => logError('push clear', error));
}
