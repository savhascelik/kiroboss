/** Pure model-id helpers. No `vscode` import. */
const MAX_MODEL = 200;
/** A model setting value as a plain id: a string, or an object carrying one. */
export function normalizeModel(value: unknown): string | null {
  if (typeof value === 'string') {
    const id = value.trim();
    return id.length > 0 && id.length <= MAX_MODEL ? id : null;
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    for (const key of ['id', 'modelId', 'model', 'name']) {
      const id = normalizeModel(rec[key]);
      if (id) return id;
    }
  }
  return null;
}
/** First model from `kiroAgent.modelSelection`, then `kiroAgent.agentModelSelection`. */
export function pickIdeModel(modelSelection: unknown, agentModelSelection: unknown): string | null {
  return normalizeModel(modelSelection) ?? normalizeModel(agentModelSelection);
}
/** `chat.defaultModel` from the CLI settings file: a flat dotted key or a nested object. Null on broken JSON. */
export function readCliModel(jsonText: string): string | null {
  let data: unknown;
  try {
    data = JSON.parse(jsonText.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  const flat = normalizeModel(rec['chat.defaultModel']);
  if (flat) return flat;
  const chat = rec.chat;
  if (typeof chat === 'object' && chat !== null && !Array.isArray(chat)) {
    return normalizeModel((chat as Record<string, unknown>).defaultModel);
  }
  return null;
}
