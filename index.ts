/**
 * Auto mode: a reviewer model approves, denies or escalates permission
 * requests, in the spirit of Claude Code's auto mode. See README.md.
 *
 * This file only wires the parts in src/server together: controllers (the entry points OpenCode and the UIs call),
 * services (the decisions), repositories (state, storage and everything we ask OpenCode).
 */
import { Plugin } from '@opencode/plugin';
import { createServer } from './src/server/context.ts';
import { registerCommands } from './src/server/controllers/commands.ts';
import { subscribeEvents } from './src/server/controllers/events.ts';
import { registerPermissionHook } from './src/server/controllers/permission-hook.ts';
import { registerRpc } from './src/server/controllers/rpc.ts';
import { registerToolHooks } from './src/server/controllers/tool-hooks.ts';

export default Plugin.define({
  id: 'auto-mode',
  async setup(ctx) {
    const server = await createServer(ctx);
    const rpc = await registerRpc(server);
    const commands = await registerCommands(server);
    const reviewHooks = await server.reviewer.register();
    const toolHooks = await registerToolHooks(server);
    const permission = await registerPermissionHook(server);
    const abort = new AbortController();
    subscribeEvents(server, abort.signal);

    return async () => {
      abort.abort();
      await Promise.allSettled([
        server.records.flush(),
        permission.dispose(),
        ...toolHooks.map((hook) => hook.dispose()),
        ...reviewHooks.map((hook) => hook.dispose()),
        rpc.dispose(),
        commands.dispose(),
      ]);
    };
  },
});
