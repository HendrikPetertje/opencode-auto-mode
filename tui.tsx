/**
 * Auto mode TUI: a sidebar list of the latest decisions, a footer icon when
 * the sidebar is hidden, and a modal to browse decisions, change what happens
 * to a command for the rest of the session, and edit settings. The parts live
 * in src/tui; this file is only the entry OpenCode loads.
 */
import { Plugin } from '@opencode/plugin/tui';
import { setupApp } from './src/tui/app.tsx';

export default Plugin.define({
  id: 'auto-mode.tui',
  setup: setupApp,
});
