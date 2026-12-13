import type { CallRecord } from '../shared/records.ts';

const GLYPH: Record<string, string> = { reviewing: '◌', running: '·', allow: '✓', deny: '✗', ask: '?' };
export const TONE: Record<string, string> = {
  reviewing: 'var(--icon-warning-base, #f6c177)',
  allow: 'var(--icon-success-base, #9ccfd8)',
  deny: 'var(--icon-critical-base, #eb6f92)',
  ask: 'var(--icon-warning-base, #f6c177)',
};
export const MUTED = 'var(--text-weak, #6e6a86)';
export const HOVER = 'var(--surface-raised-base-hover, rgba(128,128,128,.2))';
export const LOG_PATH = '~/.local/state/opencode-auto-mode';

export const glyph = (r: CallRecord) => ({ text: GLYPH[r.status] ?? '·', color: TONE[r.status] ?? MUTED });
