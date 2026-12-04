/** Reads all of STDIN as UTF-8. Resolves with what arrived when the timeout or the byte cap is hit. Never rejects. */
export function readStdin(timeoutMs = 3000, maxBytes = 8 * 1024 * 1024): Promise<string> {
  return new Promise((resolve) => {
    const input = process.stdin;
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      input.removeAllListeners('data');
      input.removeAllListeners('end');
      input.pause();
      resolve(size > maxBytes ? '' : Buffer.concat(chunks).toString('utf8'));
    };
    const timer = setTimeout(finish, timeoutMs);
    input.on('data', (chunk: Buffer | string) => {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      size += buffer.length;
      if (size > maxBytes) finish();
      else chunks.push(buffer);
    });
    input.on('end', finish);
    input.on('error', finish);
  });
}

/** Parses the hook payload. Anything that is not a JSON object becomes an empty object. */
export function parsePayload(raw: string): Record<string, unknown> {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (text.length === 0) return {};
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
