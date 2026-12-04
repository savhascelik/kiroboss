/** Stored prompts are cut to this many characters after redaction. */
export const PROMPT_LIMIT = 200;
/** Redaction runs on this many leading characters, so a secret that crosses the cut is still caught. */
const REDACT_WINDOW = 1000;
const MARK = '[redacted]';

const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // PEM private key blocks, complete or cut off.
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, MARK],
  // Authorization headers.
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${MARK}`],
  // key = value and key: value assignments of secret-like names.
  [
    /\b([A-Za-z0-9_-]*(?:api[_-]?key|apikey|token|secret|passw(?:or)?d|pwd|access[_-]?key|private[_-]?key|client[_-]?secret|auth))\b(\s*[:=]\s*)(["']?)[^\s"',;]{3,}\3/gi,
    `$1$2${MARK}`,
  ],
  // Common provider token shapes (prefixed keys, cloud access key ids, signed web tokens).
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g, MARK],
  [/\b(?:gh[pousr]_|glpat-|xox[abposr]-|npm_)[A-Za-z0-9_-]{16,}/g, MARK],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, MARK],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, MARK],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, MARK],
  // Credentials inside URLs.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, `$1${MARK}@`],
  // E-mail addresses.
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, MARK],
  // Long hex and base64 runs.
  [/\b[0-9a-fA-F]{32,}\b/g, MARK],
  [/[A-Za-z0-9+/_-]{40,}={0,2}/g, MARK],
];

/** Removes secret-looking text, then cuts the prompt to PROMPT_LIMIT characters. */
export function redactPrompt(prompt: string): string {
  let text = prompt.slice(0, REDACT_WINDOW);
  for (const [pattern, replacement] of RULES) text = text.replace(pattern, replacement);
  return Array.from(text).slice(0, PROMPT_LIMIT).join('');
}

export type SafePrompt = { prompt: string } | { prompt: null; promptRedactionFailed: true };

/** Never throws. When redaction fails, the prompt is dropped. */
export function safePrompt(prompt: unknown): SafePrompt {
  if (typeof prompt !== 'string') return { prompt: null, promptRedactionFailed: true };
  try {
    return { prompt: redactPrompt(prompt) };
  } catch {
    return { prompt: null, promptRedactionFailed: true };
  }
}
