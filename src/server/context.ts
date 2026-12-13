import { parseModel } from '../shared/options.ts';
import type { ProjectSettings } from '../shared/settings.ts';
import { logError } from '../utils/log.ts';
import { type ResolvedOptions, resolveOptions } from './config.ts';
import { policyFrom } from './prompts.ts';
import { createEditModes } from './repositories/edit-modes.ts';
import { createHost } from './repositories/host.ts';
import { createNotifier } from './repositories/notifier.ts';
import { createRecords } from './repositories/records.ts';
import { createReviewer } from './repositories/reviewer.ts';
import { createSessions } from './repositories/sessions.ts';
import { createSettings } from './repositories/settings.ts';
import { createStore } from './repositories/store.ts';
import type { Ctx, ModelRef } from './types.ts';

/** Everything the services and controllers share, built once in `setup`. */
export interface Server {
  ctx: Ctx;
  options: ResolvedOptions;
  policy: ReturnType<typeof policyFrom>;
  /** The project's picked reviewer, else the `model` option. */
  reviewerFor: (settings: ProjectSettings) => ModelRef | undefined;
  notifier: ReturnType<typeof createNotifier>;
  settings: Awaited<ReturnType<typeof createSettings>>;
  sessions: ReturnType<typeof createSessions>;
  records: ReturnType<typeof createRecords>;
  host: ReturnType<typeof createHost>;
  editModes: ReturnType<typeof createEditModes>;
  reviewer: ReturnType<typeof createReviewer>;
}

export async function createServer(ctx: Ctx): Promise<Server> {
  const options = resolveOptions(ctx.options as Record<string, unknown>);
  if (options.problem) logError(options.problem);
  const store = createStore(ctx);
  const notifier = createNotifier();
  const records = createRecords(store, notifier, options);
  return {
    ctx,
    options,
    policy: policyFrom(options.policy),
    reviewerFor: (settings) => parseModel(settings.model) ?? options.model,
    notifier,
    settings: await createSettings(store, options),
    sessions: createSessions(store),
    records,
    host: createHost(ctx, options),
    editModes: createEditModes(ctx, notifier),
    reviewer: createReviewer(ctx, records),
  };
}
