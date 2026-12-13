import type { AlikeEntry } from '../../shared/overrides.ts';
import { exactKey } from '../../shared/overrides.ts';
import type { CallRecord } from '../../shared/records.ts';
import { effectiveSettings, type ProjectSettings } from '../../shared/settings.ts';
import type { Server } from '../context.ts';
import { collectDocuments } from '../documents.ts';
import type { EditMode } from '../edit-mode.ts';
import { onGuard, onReview } from '../guard.ts';
import {
  alikePrompt,
  parseAlike,
  parseDecision,
  parseTriage,
  questionPrompt,
  type ReviewRequest,
  systemPrompt,
} from '../prompts.ts';
import { sandboxOn } from '../repositories/sandbox.ts';
import { fileChanging } from '../tiers.ts';
import { buildTranscript } from '../transcript.ts';
import type { ModelRef, PermissionEvent, SessionInfo } from '../types.ts';
import { allow, deny, escalate } from './verdict.ts';

/** Marks the row as being reviewed and tells the UIs. */
function startReview(s: Server, record: CallRecord) {
  record.status = 'reviewing';
  record.reason = '';
  s.records.emit(record.rootID);
}

async function documentsFor(s: Server, info: SessionInfo, settings: ProjectSettings) {
  return collectDocuments({
    directory: info.directory,
    settings: effectiveSettings(settings, await s.host.memoryAvailable()),
    memoryDir: s.options.memoryDir,
    memoryFile: s.options.memoryFile,
  });
}

/** The reviewer decides this call: a quick check first, then the full reasoning. Applies the verdict to the event. */
export async function review(
  s: Server,
  event: PermissionEvent,
  record: CallRecord,
  info: SessionInfo,
  messages: unknown[],
  settings: ProjectSettings,
  model: ModelRef,
  edits: EditMode,
) {
  startReview(s, record);

  const transcript = buildTranscript(messages, settings.messages, event.source?.id);
  const inSubagent = info.rootID !== event.sessionID;
  const mainTranscript = inSubagent
    ? buildTranscript(await s.host.messagesFor(info.rootID), settings.messages).text
    : undefined;
  const docs = await documentsFor(s, info, settings);
  // On guard: this review uses up one of the guarded calls (a deny resets it to the full count).
  const guard = s.records.guard(record.rootID);
  const guarded = onGuard(guard);
  if (guarded) s.records.setGuard(record.rootID, onReview(guard));

  const request: ReviewRequest = {
    action: event.action,
    subject: record.subject,
    agent: event.agent,
    directory: info.directory,
    transcript: transcript.text,
    background: docs.background,
    instructions: docs.instructions,
    mainTranscript,
    recentDenials: guarded ? guard.recent : undefined,
    // The sandbox is about what commands touch; MCP tools (memory, docs, …) aren't in its scope.
    sandbox: sandboxOn(info.directory) && (event.action === 'shell' || event.action === 'external_directory'),
    // Like the sandbox note: only where files change. MCP tools (memory, docs, …) aren't file edits.
    readOnly: edits.readOnly && fileChanging(event.action) ? { editable: edits.editable } : undefined,
  };
  const system = systemPrompt(s.policy, docs.background, docs.instructions);
  const key = exactKey(record.action, record.subject);
  if (info.provider && info.provider !== model.providerID) s.reviewer.markTextOnly(event.sessionID, model);

  if (!guarded && !request.readOnly) {
    const triage = await s.reviewer.ask(
      event.sessionID,
      record.rootID,
      model,
      system,
      questionPrompt(request, 'triage'),
    );
    if (triage === undefined) return escalate(s, event, record, 'error', 'the reviewer did not answer, so you decide');
    if (parseTriage(triage) === 'allow') {
      s.sessions.approved(record.rootID).add(key);
      return allow(s, event, record, 'triage', 'quick check found nothing risky');
    }
  }

  const answer = await s.reviewer.ask(event.sessionID, record.rootID, model, system, questionPrompt(request, 'reason'));
  if (answer === undefined) return escalate(s, event, record, 'error', 'the reviewer did not answer, so you decide');
  const { decision, reason } = parseDecision(answer);
  if (decision === 'allow') {
    s.sessions.approved(record.rootID).add(key);
    return allow(s, event, record, 'reviewer', reason);
  }
  if (decision === 'deny') {
    const map = s.sessions.refused.get(record.rootID) ?? new Map();
    map.set(key, transcript.lastUserID);
    s.sessions.refused.set(record.rootID, map);
    return deny(s, event, record, 'reviewer', reason);
  }
  return escalate(s, event, record, 'reviewer', reason);
}

/** "Always allow" on a `alikeTools` tool: does the reviewer find this call alike to one the user allowed? */
export async function alikeCheck(
  s: Server,
  event: PermissionEvent,
  record: CallRecord,
  info: SessionInfo,
  messages: unknown[],
  settings: ProjectSettings,
  model: ModelRef,
  alikes: AlikeEntry[],
): Promise<AlikeEntry | undefined> {
  startReview(s, record);
  const docs = await documentsFor(s, info, settings);
  const request: ReviewRequest = {
    action: event.action,
    subject: record.subject,
    agent: event.agent,
    directory: info.directory,
    transcript: buildTranscript(messages, settings.messages, event.source?.id).text,
    background: docs.background,
    instructions: docs.instructions,
  };
  const system = systemPrompt(s.policy, docs.background, docs.instructions);
  if (info.provider && info.provider !== model.providerID) s.reviewer.markTextOnly(event.sessionID, model);
  const answer = await s.reviewer.ask(event.sessionID, record.rootID, model, system, alikePrompt(request, alikes));
  const index = answer === undefined ? undefined : parseAlike(answer, alikes.length);
  return index === undefined ? undefined : alikes[index];
}
