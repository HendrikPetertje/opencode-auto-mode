import { RGBA } from '@opentui/core';
import type { Override } from '../shared/overrides.ts';
import type { Payload } from '../shared/payload.ts';
import type { CallRecord } from '../shared/records.ts';

export const ICON = {
  shield: '\uF132',
  power: '\uF011',
  pencil: '\uF040',
  gear: '\uF013',
  globe: '\uF0AC',
  folder: '\uF07B',
  messages: '\uF086',
  review: '\uF06E',
  model: '\uF2DB',
  guard: '\uF071',
  logs: '\uF07C',
  filter: '\uF0B0',
  bell: '\uF0F3',
};
export const SPINNER = ['◜', '◠', '◝', '◞', '◡', '◟'];

// Terminal palette slots, so Ghostty's Rosé Pine (or any theme) supplies the
// colours: 1 love, 2 pine, 3 gold, 4 foam, 5 iris, 8 muted. The hex values
// are only used when the terminal palette is unknown.
export type TuiColor = RGBA | string;

function ansi(index: number, fallback: string): TuiColor {
  // An older host's OpenTUI has no `fromIndex`.
  if (typeof RGBA?.fromIndex === 'function') {
    try {
      return RGBA.fromIndex(index, fallback);
    } catch {}
  }
  return fallback;
}
export const COLOR = {
  love: ansi(1, '#eb6f92'),
  pine: ansi(2, '#31748f'),
  gold: ansi(3, '#f6c177'),
  foam: ansi(4, '#9ccfd8'),
  iris: ansi(5, '#c4a7e7'),
  muted: ansi(8, '#6e6a86'),
  surface: ansi(0, '#26233a'),
};

export const OVERRIDE_COLOR: Record<Override, TuiColor> = {
  deny: COLOR.love,
  check: COLOR.gold,
  allow: COLOR.foam,
};

export function statusGlyph(record: CallRecord, frame: number): { glyph: string; color: TuiColor } {
  switch (record.status) {
    case 'reviewing':
      return { glyph: SPINNER[frame % SPINNER.length], color: COLOR.gold };
    case 'running':
      return { glyph: '·', color: COLOR.muted };
    case 'allow':
      return { glyph: '✓', color: COLOR.foam };
    case 'deny':
      return { glyph: '✗', color: COLOR.love };
    case 'ask':
      return { glyph: '?', color: COLOR.gold };
    default:
      return { glyph: '·', color: COLOR.muted };
  }
}

/** File yolo: on (foam), off (muted), or on but inactive because the agent can't edit files (gold). */
export function yoloStyle(payload: Payload | undefined): { label: string; color: TuiColor } {
  if (!payload?.yoloEdits) return { label: 'OFF', color: COLOR.muted };
  return payload.readOnly ? { label: 'Inactive', color: COLOR.gold } : { label: 'ON', color: COLOR.foam };
}
