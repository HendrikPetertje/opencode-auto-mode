import { isRecord } from './values.ts';
/** A message from the server for the TUI and desktop app to show as a toast (event `notice` of the RPC). */
export interface Notice {
  id: string;
  /** `session`: only where that session is on screen (a reply to a command). `any`: wherever the toast channel is on. */
  scope: 'session' | 'any';
  sessionID?: string;
  title: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

export const NOTICE_VARIANTS = ['info', 'success', 'warning', 'error'] as const;

/** The `notice` event's payload. */
export const isNotice = (value: unknown): value is Notice =>
  isRecord(value) && typeof value.title === 'string' && typeof value.message === 'string';
