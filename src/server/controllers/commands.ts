import type { Server } from '../context.ts';
import { runCommand } from '../services/commands.ts';

/**
 * `/am` for every client, the browser and phone included: it runs here on the server. The answer goes out as a `notice`
 * event, which the TUI and desktop app show as a toast where that session is on screen.
 */
export const registerCommands = (s: Server) =>
  s.ctx.command.transform((editor) => {
    editor.add({
      name: 'am',
      description: 'Auto mode: status, on/off, guard off, yolo, notify toast|push on|off, show',
      execute: async ({ sessionID, prompt }) => {
        const text = String((prompt as { text?: string } | undefined)?.text ?? '');
        const result = await runCommand(s, { sessionID, text });
        if (!result.message) return;
        s.notifier.notice({
          id: `auto-mode:command:${Date.now()}`,
          scope: 'session',
          sessionID,
          title: 'Auto mode',
          message: result.message,
          variant: result.variant,
        });
      },
    });
  });
