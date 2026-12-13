import type { CallUsage } from '../../shared/cost.ts';
import { field } from '../../shared/values.ts';
import { logError } from '../../utils/log.ts';
import { withTimeout } from '../../utils/timeout.ts';
import type { Ctx, ModelRef, SessionID } from '../types.ts';
import type { Records } from './records.ts';

const REVIEW_TIMEOUT_MS = 30_000;
const REVIEW_ATTEMPTS = 2;

interface PendingReview {
  sessionID: string;
  model: ModelRef;
  system: string;
  shaped: boolean;
  mismatch: boolean;
}

type Answer = { text: string; usage?: CallUsage };

const textOf = (message: unknown): string => {
  const content = field(message, 'content');
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part: unknown) => {
      const text = field(part, 'text');
      return typeof text === 'string' ? text : '';
    })
    .join('\n');
};

/**
 * Asks the reviewer model. Reviews run as transient `ctx.session.generate` calls on the session that
 * needs them: no new session, nothing added to history, and the call
 * reports tokens and cost. Two hooks shape them (`register`):
 * `experimental.model.resolve` swaps in the reviewer model, `generate`
 * replaces the system prompt and drops the session history so only the
 * review question is sent. A call is only trusted when the `generate` hook
 * saw its nonce; otherwise the answer is discarded and the call is redone
 * through `generate.text` (no cost reported, counted as unpriced).
 */
export function createReviewer(ctx: Ctx, records: Records) {
  const pending = new Map<string, PendingReview>();
  /** `session + reviewer provider` pairs where model.resolve can't switch providers. */
  const textOnly = new Set<string>();
  const pairKey = (sessionID: string, model: ModelRef) => `${sessionID}\u0000${model.providerID}`;
  let sessionPathBroken = false;
  let nonceCounter = 0;

  const viaText = async (model: ModelRef, system: string, question: string): Promise<Answer | undefined> => {
    // `ctx.generate` is the older name of `ctx.experimental.generate.text`.
    const api = typeof ctx.experimental?.generate?.text === 'function' ? ctx.experimental.generate : ctx.generate;
    const prompt = `${system}\n\n${question}`;
    for (let attempt = 1; attempt <= REVIEW_ATTEMPTS; attempt++) {
      try {
        const result = await withTimeout(api.text({ prompt, model }), REVIEW_TIMEOUT_MS);
        if (typeof result?.text === 'string') return { text: result.text };
      } catch (error) {
        logError(`review attempt ${attempt} (generate.text)`, error);
      }
    }
    return undefined;
  };

  const viaSession = async (
    sessionID: string,
    model: ModelRef,
    system: string,
    question: string,
  ): Promise<Answer | 'unavailable'> => {
    const nonce = `am-${Date.now().toString(36)}-${(nonceCounter++).toString(36)}`;
    const entry: PendingReview = { sessionID, model, system, shaped: false, mismatch: false };
    pending.set(nonce, entry);
    try {
      const result = await withTimeout(
        ctx.session.generate({ sessionID: sessionID as SessionID, prompt: `${question}\n\n[review ${nonce}]` }),
        REVIEW_TIMEOUT_MS,
      );
      if (entry.mismatch) {
        textOnly.add(pairKey(sessionID, model));
        return 'unavailable';
      }
      if (!entry.shaped) {
        sessionPathBroken = true;
        logError('session.generate ran without the generate hook; using generate.text from now on');
        return 'unavailable';
      }
      if (typeof result?.text !== 'string') return 'unavailable';
      return { text: result.text, usage: { cost: result.cost, tokens: result.tokens } };
    } catch (error) {
      logError('session.generate review failed; falling back to generate.text', error);
      sessionPathBroken = true;
      return 'unavailable';
    } finally {
      pending.delete(nonce);
    }
  };

  /** The reviewer's answer text, or undefined when it did not answer. Adds the call's cost to the session. */
  const ask = async (
    sessionID: string,
    rootID: string,
    model: ModelRef,
    system: string,
    question: string,
  ): Promise<string | undefined> => {
    let result: Answer | 'unavailable' | undefined = 'unavailable';
    if (!sessionPathBroken && !textOnly.has(pairKey(sessionID, model)))
      result = await viaSession(sessionID, model, system, question);
    if (result === 'unavailable') result = await viaText(model, system, question);
    if (!result) return undefined;
    records.addCost(rootID, result.usage);
    return result.text;
  };

  /** When the session's own provider differs from the reviewer's, model.resolve can't switch: go straight to generate.text. */
  const markTextOnly = (sessionID: string, model: ModelRef) => void textOnly.add(pairKey(sessionID, model));

  const pendingFor = (sessionID: string) => [...pending.values()].filter((entry) => entry.sessionID === sessionID);

  /** Registers the two hooks that shape review calls. Returns what to dispose on shutdown. */
  const register = async () => {
    const resolveHook = await ctx.session.hook('experimental.model.resolve', (event) => {
      if (event.kind !== 'generate') return;
      const entries = pendingFor(event.sessionID);
      if (entries.length === 0) return;
      // Concurrent reviews in one session share the same reviewer (one project setting).
      const model = entries[0].model;
      if (event.model?.providerID === model.providerID) {
        event.model = { providerID: event.model.providerID, id: model.id as typeof event.model.id };
      } else {
        // Only models of the session's own provider can be swapped in.
        for (const entry of entries) entry.mismatch = true;
      }
    });

    const generateHook = await ctx.session.hook('generate', (event) => {
      if (pending.size === 0 || !Array.isArray(event.messages)) return;
      const last = event.messages.at(-1);
      if (!last) return;
      const text = textOf(last);
      const match = text.match(/\[review (am-[a-z0-9]+-[a-z0-9]+)\]\s*$/);
      const entry = match ? pending.get(match[1]) : undefined;
      if (!entry) return;
      // Only the review question goes out: no session history, no tools.
      event.system = [{ type: 'text', text: entry.system }];
      event.messages = [last];
      event.tools = {};
      event.options = { ...(event.options ?? {}), maxTokens: entry.mismatch ? 1 : 2000 };
      entry.shaped = true;
    });

    return [resolveHook, generateHook] as { dispose: () => Promise<unknown> | unknown }[];
  };

  return { ask, markTextOnly, register };
}

export type Reviewer = ReturnType<typeof createReviewer>;
