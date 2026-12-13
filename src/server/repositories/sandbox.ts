/** Whether the sandbox-mode plugin (when loaded) has its sandbox on for this directory. */
export function sandboxOn(directory: string | undefined): boolean {
  const sandboxed = (globalThis as any).__opencodeSandboxMode?.isSandboxed;
  return typeof sandboxed === 'function' && sandboxed(directory) === true;
}
