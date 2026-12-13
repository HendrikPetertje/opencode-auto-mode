import { field } from '../../shared/values.ts';

/** Whether the sandbox-mode plugin (when loaded) has its sandbox on for this directory. */
export function sandboxOn(directory: string | undefined): boolean {
  // The other plugin publishes its state on `globalThis`; this one only reads that single function.
  const sandboxed = field(Reflect.get(globalThis, '__opencodeSandboxMode'), 'isSandboxed');
  return typeof sandboxed === 'function' && sandboxed(directory) === true;
}
