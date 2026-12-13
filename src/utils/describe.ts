/** A one-line description of a tool call's input: the command, path, URL or query, else the input as JSON. */
export function describe(tool: string, input: unknown): string {
  if (input && typeof input === 'object') {
    const record = input as Record<string, unknown>;
    for (const key of ['command', 'filePath', 'path', 'url', 'query', 'pattern', 'description']) {
      if (typeof record[key] === 'string') return record[key] as string;
    }
    try {
      return JSON.stringify(input);
    } catch {}
  }
  return typeof input === 'string' ? input : tool;
}
