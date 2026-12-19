import { OVERRIDES } from '../shared/overrides.ts';
import type { Row } from '../shared/payload.ts';
import { oneOf } from '../shared/values.ts';
import { overrideLabel } from '../shared/view.ts';
import type { App, SessionRef } from './state.ts';

/** The right-click menu on a decision: why it was decided, then "From now on" deny / check / allow, the current one checked. */
export async function showRecordMenu(
  app: App,
  session: SessionRef,
  row: Row,
  alike: readonly string[],
  at: { x?: number; y?: number },
) {
  const picked = await app.ctx.GetService('Menu').OpenAsync({
    x: at.x,
    y: at.y,
    label: 'Decision',
    items: [
      { kind: 'group', title: row.status === 'reviewing' ? 'Reviewing…' : row.reason || row.status },
      { title: `${row.action} · ${row.status} · ${row.source}`, enabled: false },
      { kind: 'separator' },
      { kind: 'group', title: 'From now on' },
      ...OVERRIDES.map((value) => ({
        id: value,
        title: overrideLabel(value, row.action, alike),
        checked: row.override === value,
      })),
    ],
  });
  if (oneOf(OVERRIDES, picked)) await app.call('setOverride', session, { recordID: row.id, value: picked });
}
