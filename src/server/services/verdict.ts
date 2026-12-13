import type { CallRecord, RecordSource } from '../../shared/records.ts';
import type { Server } from '../context.ts';
import { onDeny } from '../guard.ts';
import { DENY_SUFFIX } from '../prompts.ts';
import type { PermissionEvent } from '../types.ts';
import { notifyAsk, notifyBlock } from './notify.ts';

const MAX_CONSECUTIVE_DENIALS = 3;
const MAX_TOTAL_DENIALS = 20;

/**
 * How a decision is applied to OpenCode's permission event and recorded. A deny puts the session on guard, and too many
 * denials in a row (or in total) hand the call to the user instead.
 */

const noteApproval = (s: Server, rootID: string) => {
  const counts = s.sessions.denials.get(rootID);
  if (counts) counts.consecutive = 0;
};

/** Denies, unless too many denials in a row (or in total) say the user should look. Either way: on guard. */
export function deny(s: Server, event: PermissionEvent, record: CallRecord, source: RecordSource, reason: string) {
  s.records.setGuard(record.rootID, onDeny(s.records.guard(record.rootID), { subject: record.subject, reason }));
  const counts = s.sessions.denials.get(record.rootID) ?? { consecutive: 0, total: 0 };
  counts.consecutive += 1;
  counts.total += 1;
  s.sessions.denials.set(record.rootID, counts);
  if (counts.consecutive >= MAX_CONSECUTIVE_DENIALS || counts.total >= MAX_TOTAL_DENIALS) {
    counts.consecutive = 0;
    event.effect = 'ask';
    event.message = `auto-mode blocked ${counts.total} actions in this session, so you decide this one. Last reason: ${reason}`;
    s.records.settle(record, 'ask', 'backstop', event.message);
    notifyAsk(s, record, event.message.replace(/^auto-mode:\s*/, ''));
    return;
  }
  event.effect = 'deny';
  event.message = `auto-mode: ${reason.replace(/[.\s]+$/, '')}. ${DENY_SUFFIX}`;
  s.records.settle(record, 'deny', source, reason);
  notifyBlock(s, record, reason);
}

export function allow(s: Server, event: PermissionEvent, record: CallRecord, source: RecordSource, reason: string) {
  event.effect = 'allow';
  event.message = `auto-mode: ${reason}`;
  noteApproval(s, record.rootID);
  s.records.settle(record, 'allow', source, reason);
}

export function escalate(s: Server, event: PermissionEvent, record: CallRecord, source: RecordSource, reason: string) {
  event.effect = 'ask';
  event.message = `auto-mode: ${reason}`;
  noteApproval(s, record.rootID);
  s.records.settle(record, 'ask', source, reason);
  notifyAsk(s, record, reason);
}
