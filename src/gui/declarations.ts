import { Plugin } from '@opencode/plugin/gui';
import shield from './icons/shield.svg?raw';

/** The plugin's declarations, apart from the setup, so the files in src/gui can type `ctx` from them. */
export const declarations = Plugin.define({ icons: { shield } });
export type Ctx = Parameters<Plugin.Setup<typeof declarations>>[0];
