/**
 * Auto mode desktop part: a side-panel tab with the latest decisions, a button in the session header, and a dialog
 * with the same controls as the TUI modal. It talks to the server only through the RPC in src/rpc.ts. `bun run build`
 * bundles this file into gui/init.js, the entry named by gui/plugin.toml.
 */
import plugin from '@opencode/plugin';
import { setupApp } from './app.ts';

declare const module: { exports: unknown };

module.exports = plugin.defineWindow(setupApp);
