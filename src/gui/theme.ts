import type { CallRecord } from '../shared/records.ts';

const GLYPH: Record<string, string> = { reviewing: '◌', running: '·', allow: '✓', deny: '✗', ask: '?' };

/** Semantic color tokens, so the panel follows the desktop theme. */
export const TONE: Record<string, SemanticToken> = {
  reviewing: 'status-warning',
  allow: 'status-success',
  deny: 'status-danger',
  ask: 'status-warning',
};
export const MUTED: SemanticToken = 'text-weak';
export const LOG_PATH = '~/.local/state/opencode-auto-mode';

export const glyph = (r: CallRecord) => ({ text: GLYPH[r.status] ?? '·', color: TONE[r.status] ?? MUTED });

/** The color of a decision's title: green for an `allow` override, red for `deny`, else `fallback`. */
export const overrideTone = (override: string | undefined, fallback: SemanticToken): SemanticToken =>
  override === 'deny' ? TONE.deny : override === 'allow' ? TONE.allow : fallback;
