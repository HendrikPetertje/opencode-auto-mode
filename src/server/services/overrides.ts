import { addAllow, exactKey, isAlikeTool, type Override, removeAllow } from '../../shared/overrides.ts';
import type { CallRecord } from '../../shared/records.ts';
import type { Server } from '../context.ts';
import { clearToolAllows, modeFor } from '../repositories/sessions.ts';
import { latestUserText } from '../transcript.ts';

/** "Allow" on a row: the whole tool, or for `alikeTools` tools an alike rule (with the user's latest goal) the reviewer checks. */
async function addAllowRule(s: Server, record: CallRecord, sessionID: string) {
  const sess = await s.sessions.session(record.rootID);
  const goal = latestUserText(await s.host.messagesFor(sessionID));
  addAllow(sess, s.options.alikeTools, record.action, record.subject, goal);
  return sess;
}

/** The user picks deny / check / allow for this exact call in the modal. */
export async function setOverride(s: Server, record: CallRecord, value: Override) {
  const { alikeTools } = s.options;
  const sess = await s.sessions.session(record.rootID);
  const key = exactKey(record.action, record.subject);
  if (value === 'allow') {
    await addAllowRule(s, record, record.sessionID);
  } else if (modeFor(sess, alikeTools, record.action, record.subject) === 'allow') {
    removeAllow(sess, alikeTools, record.action, record.subject);
    // A whole-tool allow is marked on the row it was set on; clear that marker too.
    if (!isAlikeTool(record.action, alikeTools)) clearToolAllows(sess, record.action);
  }
  // The row an allow is set on keeps an `allow` override: it marks where the rule came from.
  if (value === 'check') delete sess.overrides[key];
  else sess.overrides[key] = value;
  s.sessions.approvedExact.get(record.rootID)?.delete(key);
  s.sessions.refused.get(record.rootID)?.delete(key);
  await s.sessions.save(record.rootID, sess);
  s.records.emit(record.rootID);
}

/** The user answered "always" on OpenCode's permission prompt: same as "allow" on the row in the modal. */
export async function allowFromPrompt(s: Server, record: CallRecord, sessionID: string) {
  const sess = await addAllowRule(s, record, sessionID);
  sess.overrides[exactKey(record.action, record.subject)] = 'allow';
  await s.sessions.save(record.rootID, sess);
  s.records.emit(record.rootID);
}
