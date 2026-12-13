import { type CallRecord, shorten } from '../shared/records.ts';
import { GUARD_REVIEWS } from './guard.ts';

/** The words of the notifications: pure, so the toast and the push say the same thing. */

const note = (guardRemaining: number) =>
  guardRemaining > 0
    ? ` Vigilance mode is on: the next ${guardRemaining} reviewed calls get a closer look. /am guard off ends it.`
    : '';

const sentence = (text: string) => text.replace(/[.\s]+$/, '');

/** Auto mode hands the call to you: shown with the reason (and, after a backstop, the vigilance reminder). */
export function askNotice(record: Pick<CallRecord, 'action' | 'subject'>, reason: string, guardRemaining = 0) {
  return {
    title: 'Auto mode needs you',
    message: `${sentence(reason)}. ${shorten(record, 60)}.${note(guardRemaining)}`,
  };
}

/** Auto mode blocked the call; a deny always puts the session on guard. */
export function blockNotice(
  record: Pick<CallRecord, 'action' | 'subject'>,
  reason: string,
  guardRemaining = GUARD_REVIEWS,
) {
  return {
    title: 'Auto mode blocked a call',
    message: `${sentence(reason)}. ${shorten(record, 60)}.${note(guardRemaining)}`,
  };
}
