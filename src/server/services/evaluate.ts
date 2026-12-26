import { exactKey, isAlikeTool } from '../../shared/overrides.ts';
import type { CallRecord } from '../../shared/records.ts';
import { describe } from '../../utils/describe.ts';
import { logError } from '../../utils/log.ts';
import { NO_MODEL } from '../config.ts';
import { configuredRules, userDecides } from '../config-rules.ts';
import type { Server } from '../context.ts';
import { editableByAgent } from '../edit-mode.ts';
import { onGuard } from '../guard.ts';
import { sandboxOn } from '../repositories/sandbox.ts';
import { classify, EDIT_ACTIONS, fileChanging } from '../tiers.ts';
import { buildTranscript, findToolCall, findToolCommand } from '../transcript.ts';
import type { PermissionEvent, SessionInfo } from '../types.ts';
import { alikeCheck, explain, review } from './review.ts';
import { allow, deny, escalate } from './verdict.ts';

/** What the permission event says about one call, and the row that shows it. */
interface Call {
  record: CallRecord;
  info: SessionInfo;
  resources: string[];
  messages: unknown[] | undefined;
  /** The full shell command, recovered by tool-call ID. */
  command: string | undefined;
  /** The tool this call belongs to, when a shell call checks `external_directory` first. */
  tool: string | undefined;
}

/** Finds or creates the row for this permission check, with the real input as its subject. */
async function rowFor(s: Server, event: PermissionEvent, info: SessionInfo): Promise<Call> {
  const callID = event.source?.id ? String(event.source.id) : undefined;
  const resources: string[] = [...(event.resources ?? [])];
  // MCP tools and the like check the catch-all "*"; the reviewer and the exact-command cache need the real input.
  const wildcard = event.action !== 'shell' && resources.every((resource) => resource === '*');
  const messages = event.action === 'shell' || wildcard ? await s.host.messagesFor(event.sessionID) : undefined;
  const command = event.action === 'shell' ? findToolCommand(messages ?? [], callID) : undefined;
  const call = wildcard ? findToolCall(messages ?? [], callID) : undefined;
  const subject =
    event.action === 'shell'
      ? (command ?? resources.join(' && '))
      : call
        ? call.name === event.action
          ? describe(call.name, call.input)
          : `inside ${call.name}: ${describe(call.name, call.input)}`
        : resources.join('\n');

  // One tool call can check several actions (shell checks external_directory first); give each its own row.
  const existing = callID ? s.records.get(callID) : undefined;
  const tool = existing?.status === 'running' || existing?.status === 'off' ? existing.action : undefined;
  const id =
    callID && (!existing || existing.status === 'running' || existing.status === 'off')
      ? callID
      : `${callID ?? 'eval'}:${event.action}:${Date.now()}`;
  const record: CallRecord = s.records.get(id) ?? {
    id,
    sessionID: event.sessionID,
    rootID: info.rootID,
    action: event.action,
    subject,
    resources,
    status: 'running',
    source: 'tool',
    reason: '',
    at: Date.now(),
    edit: EDIT_ACTIONS.has(event.action),
  };
  Object.assign(record, { action: event.action, subject, resources, edit: EDIT_ACTIONS.has(event.action) });
  s.records.upsert(record);
  return { record, info, resources, messages, command, tool };
}

/** Handles OpenCode's `permission.evaluate` hook: sets `event.effect` / `event.message`. */
export async function evaluate(s: Server, event: PermissionEvent): Promise<void> {
  let record: CallRecord | undefined;
  try {
    const info = await s.host.sessionInfo(event.sessionID);
    await s.records.ensure(info.rootID);
    const call = await rowFor(s, event, info);
    record = call.record;
    await decide(s, event, call);
  } catch (error) {
    logError('evaluate', error);
    if (record && s.settings.global.enabled)
      escalate(s, event, record, 'error', 'auto-mode hit an error, so you decide');
  }
}

/**
 * The decision chain; the order matters (see OUTLINE.md): off, sandbox, the user's own rules, read-only agents,
 * the user's overrides for this session, instant tiers, the reviewer's earlier answers, then the reviewer itself.
 */
async function decide(
  s: Server,
  event: PermissionEvent,
  { record, info, resources, messages, command, tool }: Call,
): Promise<void> {
  const { global } = s.settings;
  const { settle } = s.records;
  const subject = record.subject;

  if (!global.enabled) return settle(record, 'off', 'off', `auto mode is off; OpenCode decided: ${event.effect}`);

  // The sandbox-mode plugin, when loaded: with its sandbox on, file tools reaching outside the project are the
  // user's call. Shell commands are still reviewed (they can reach outside in ways the check doesn't see).
  if (event.effect === 'deny' && typeof event.message === 'string' && event.message.startsWith('sandbox-mode')) {
    return settle(record, 'deny', 'sandbox', event.message.replace(/^sandbox-mode:\s*/, ''));
  }
  const inSandbox = sandboxOn(info.directory);
  if (inSandbox && event.action === 'external_directory' && tool !== 'shell') {
    return escalate(
      s,
      event,
      record,
      'sandbox',
      'the sandbox is on and this file tool reaches outside the project, so you decide',
    );
  }

  const rules = configuredRules(info.directory, event.agent);
  if (userDecides(rules, event.action, resources)) {
    return settle(record, event.effect, 'config', `your permission rules decide this (${event.effect})`);
  }

  const sess = await s.sessions.session(info.rootID);
  const proj = await s.settings.project(info.projectKey);
  const key = exactKey(event.action, subject);

  // A read-only agent (plan mode): file changes are refused before any user shortcut can allow them.
  const edits = await s.editModes.editModeFor(event.sessionID, event.agent, info.directory);
  if (info.rootID === event.sessionID) s.editModes.note(info.rootID, edits.readOnly);
  const strict = edits.readOnly && fileChanging(event.action);
  const tier = classify({
    action: event.action,
    resources,
    command,
    tool,
    yoloEdits: global.yoloEdits,
    readOnly: edits.readOnly,
  });
  if (tier.tier === 'deny' && tier.readOnly) return deny(s, event, record, 'edits-off', tier.reason);
  if (edits.readOnly && EDIT_ACTIONS.has(event.action)) {
    if (editableByAgent(edits, resources, info.directory)) {
      return allow(s, event, record, 'config', "the read-only agent's own rules let it edit these files");
    }
    return deny(s, event, record, 'edits-off', 'edits files while the agent is read-only (edits are turned off)');
  }

  const override = sess.overrides[key];
  if (override === 'deny') return deny(s, event, record, 'override', 'you set this command to deny for this session');
  if (override === 'allow' && !strict)
    return allow(s, event, record, 'override', 'you allowed this command for this session');
  if (
    override !== 'check' &&
    !strict &&
    !isAlikeTool(event.action, s.options.alikeTools) &&
    sess.always.includes(event.action)
  ) {
    const origin = Object.entries(sess.overrides).find(
      ([other, mode]) => mode === 'allow' && other.startsWith(`${event.action}\u0000`) && other !== key,
    );
    if (origin) record.allowedBy = { action: event.action, subject: origin[0].slice(event.action.length + 1) };
    return allow(s, event, record, 'always', 'you always allowed this tool for this session');
  }

  if (tier.tier === 'deny') return deny(s, event, record, 'catastrophic', tier.reason);
  if (tier.tier === 'allow') return allow(s, event, record, tier.yolo ? 'yolo' : 'read-only', tier.reason);

  if (proj.settings.review === 'prompts' && event.effect !== 'ask' && !strict) {
    return settle(record, event.effect, 'config', 'OpenCode allows this and review is set to prompts only');
  }
  const reviewer = s.reviewerFor(proj.settings);
  if (!reviewer) return escalate(s, event, record, 'error', NO_MODEL);

  // Review level `explain`: what OpenCode would ask you about still goes to you, with a note on what it does.
  if (proj.settings.review === 'explain' && event.effect === 'ask' && !strict) {
    const all = messages ?? (await s.host.messagesFor(event.sessionID));
    return explain(s, event, record, info, all, proj.settings, reviewer, edits);
  }

  if (
    override !== 'check' &&
    !strict &&
    !onGuard(s.records.guard(info.rootID)) &&
    s.sessions.approved(info.rootID).has(key)
  ) {
    return allow(s, event, record, 'cache', 'the reviewer allowed this exact command earlier in this session');
  }
  const all = messages ?? (await s.host.messagesFor(event.sessionID));
  const lastUserID = buildTranscript(all, 1).lastUserID;
  const refusedFor = s.sessions.refused.get(info.rootID);
  if (override !== 'check' && refusedFor?.has(key) && refusedFor.get(key) === lastUserID) {
    return deny(
      s,
      event,
      record,
      'refused',
      'the reviewer refused this exact command already; it stays refused until you send a new message',
    );
  }
  const alikes = sess.alikes.filter((entry) => entry.action === event.action);
  if (override !== 'check' && !strict && alikes.length > 0 && !onGuard(s.records.guard(info.rootID))) {
    const match = await alikeCheck(s, event, record, info, all, proj.settings, reviewer, alikes);
    if (match) {
      record.allowedBy = { action: match.action, subject: match.subject };
      return allow(s, event, record, 'alike', 'the reviewer found it alike to a call you always allowed this session');
    }
  }

  await review(s, event, record, info, all, proj.settings, reviewer, edits);
}
