import { addUsage, type CallUsage, type CostTotal, emptyCost } from '../../shared/cost.ts';
import type { CallRecord, RecordSource, RecordStatus } from '../../shared/records.ts';
import { logDecision } from '../../utils/log.ts';
import type { ResolvedOptions } from '../config.ts';
import { type Guard, idleGuard } from '../guard.ts';
import type { Notifier } from './notifier.ts';
import { processState } from './process-state.ts';
import type { Store } from './store.ts';

const MAX_RECORDS = 300;
const SAVE_DELAY_MS = 500;

/**
 * The decision rows per root session, with the reviewer cost and the guard. Persisted per root session so the list
 * survives plugin reloads (every config save reloads plugins); writes are debounced per session.
 */
export function createRecords(store: Store, notifier: Notifier, options: ResolvedOptions) {
  const state = processState();
  const records = (state.records ??= new Map<string, CallRecord[]>());
  const byID = (state.byID ??= new Map<string, CallRecord>());
  const loading = (state.loading ??= new Map<string, Promise<void>>());
  const costs = (state.costs ??= new Map<string, CostTotal>());
  const guards = (state.guards ??= new Map<string, Guard>());
  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const snapshot = (rootID: string) => ({
    list: records.get(rootID) ?? [],
    cost: costs.get(rootID) ?? emptyCost(),
    guard: guards.get(rootID) ?? idleGuard(),
  });

  const ensure = (rootID: string): Promise<void> => {
    if (!rootID || records.has(rootID)) return Promise.resolve();
    let pending = loading.get(rootID);
    if (!pending) {
      pending = (async () => {
        const stored = await store.load<{ list?: CallRecord[]; cost?: CostTotal; guard?: Guard }>(
          `records:${rootID}`,
          {},
        );
        if (records.has(rootID)) return;
        const list = Array.isArray(stored.list) ? stored.list : [];
        for (const record of list) {
          // A reload interrupted these; they will never settle now.
          if (record.status === 'running' || record.status === 'reviewing') {
            record.status = 'off';
            record.source = 'off';
            record.reason = 'interrupted by a plugin reload';
          }
          byID.set(record.id, record);
        }
        records.set(rootID, list);
        costs.set(rootID, { ...emptyCost(), ...(stored.cost ?? {}) });
        guards.set(rootID, { ...idleGuard(), ...(stored.guard ?? {}) });
      })().finally(() => loading.delete(rootID));
      loading.set(rootID, pending);
    }
    return pending;
  };

  const persist = (rootID: string) => {
    if (!records.has(rootID)) return;
    clearTimeout(saveTimers.get(rootID));
    saveTimers.set(
      rootID,
      setTimeout(() => {
        saveTimers.delete(rootID);
        void store.save(`records:${rootID}`, snapshot(rootID));
      }, SAVE_DELAY_MS),
    );
  };

  /** Something changed for this session (`*` = the global settings): save it and tell the UIs. */
  const emit = (rootID: string) => {
    if (rootID !== '*') persist(rootID);
    notifier.changed(rootID);
  };

  const upsert = (record: CallRecord) => {
    if (!byID.has(record.id)) {
      const list = records.get(record.rootID) ?? [];
      list.push(record);
      if (list.length > MAX_RECORDS) for (const old of list.splice(0, list.length - MAX_RECORDS)) byID.delete(old.id);
      records.set(record.rootID, list);
      byID.set(record.id, record);
    }
    emit(record.rootID);
  };

  const settle = (record: CallRecord, status: RecordStatus, source: RecordSource, reason: string) => {
    record.status = status;
    record.source = source;
    record.reason = reason;
    record.at = Date.now();
    emit(record.rootID);
    if (options.log && status !== 'off' && status !== 'running' && status !== 'reviewing') {
      logDecision({
        session: record.sessionID,
        action: record.action,
        subject: record.subject,
        decision: status,
        source,
        reason,
      });
    }
  };

  /** Saves what is waiting for its debounce (on shutdown). */
  const flush = async () => {
    const flushes = [...saveTimers.entries()].map(([rootID, timer]) => {
      clearTimeout(timer);
      return store.save(`records:${rootID}`, snapshot(rootID));
    });
    saveTimers.clear();
    await Promise.allSettled(flushes);
  };

  return {
    list: (rootID: string) => records.get(rootID) ?? [],
    get: (id: string) => byID.get(id),
    has: (id: string) => byID.has(id),
    ensure,
    emit,
    upsert,
    settle,
    flush,
    cost: (rootID: string) => costs.get(rootID) ?? emptyCost(),
    addCost: (rootID: string, usage: CallUsage | undefined) => {
      costs.set(rootID, addUsage(costs.get(rootID) ?? emptyCost(), usage));
      emit(rootID);
    },
    guard: (rootID: string) => guards.get(rootID) ?? idleGuard(),
    setGuard: (rootID: string, guard: Guard) => void guards.set(rootID, guard),
  };
}

export type Records = ReturnType<typeof createRecords>;
