import type { Server } from '../context.ts';
import { evaluate } from '../services/evaluate.ts';

/** OpenCode calls this after its own rules, for `allow` and `ask` results (a configured `deny` never reaches it). */
export const registerPermissionHook = (s: Server) =>
  s.ctx.permission.hook('evaluate', (event: any) => evaluate(s, event));
