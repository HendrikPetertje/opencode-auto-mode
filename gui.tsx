/**
 * Auto mode desktop part: a side-panel tab with the latest decisions, a strip
 * at the bottom of the window, and a dialog with the same controls as the TUI
 * modal. Talks to the server only through the RPC in src/rpc.ts. The parts live
 * in src/gui; this file is only the entry the vite build bundles.
 */
import { Plugin } from '@opencode/plugin/gui';
import { setupApp } from './src/gui/app.tsx';
import { declarations } from './src/gui/declarations.ts';

export default Plugin.define({ ...declarations, setup: setupApp });
