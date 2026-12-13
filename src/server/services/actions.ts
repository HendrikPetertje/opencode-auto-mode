import type { GlobalKey } from '../../shared/settings.ts';
import type { Server } from '../context.ts';
import { idleGuard } from '../guard.ts';

/** Changes global settings (on/off, yolo, the notification channels), saves them and tells the UIs. */
export async function updateGlobal(
  s: Server,
  patch: Partial<{ enabled: boolean; yoloEdits: boolean } & Record<GlobalKey, boolean>>,
) {
  const { global } = s.settings;
  for (const [key, value] of Object.entries(patch)) {
    if (typeof value === 'boolean') (global as unknown as Record<string, boolean>)[key] = value;
  }
  await s.settings.saveGlobal();
  s.records.emit('*');
}

/** Ends vigilance mode for a root session. Returns whether it was on. */
export async function resetGuard(s: Server, rootID: string): Promise<boolean> {
  await s.records.ensure(rootID);
  const wasOn = s.records.guard(rootID).remaining > 0;
  s.records.setGuard(rootID, idleGuard());
  s.records.emit(rootID);
  return wasOn;
}
