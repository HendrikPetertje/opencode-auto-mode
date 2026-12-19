import { Rpc } from '@opencode/plugin/rpc';

const object = { type: 'object' } as const;

/**
 * The TUI part has no access to the server's plugin options or hooks, so it
 * reads and changes everything through these methods and refreshes on
 * `changed`.
 */
export const AutoMode = Rpc.define({
  id: 'auto-mode',
  methods: {
    state: { input: object, output: object },
    setGlobal: { input: object, output: object },
    setSetting: { input: object, output: object },
    setOverride: { input: object, output: object },
    /** Runs `/am`-style text (see src/shared/commands.ts); the output is the state plus `message` and `variant`. */
    command: { input: object, output: object },
    configFile: { input: object, output: object },
  },
  events: {
    changed: { schema: object },
    /** A toast for the TUI and desktop app (`Notice`). */
    notice: { schema: object },
    /** `/am show` ran in this session: open the modal where it is on screen. */
    show: { schema: object },
  },
});

/** The names of the RPC methods. */
export type RpcMethod = keyof (typeof AutoMode)['methods'];
