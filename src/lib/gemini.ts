/**
 * Multi-key Gemini failover.
 *
 * Configure several keys in `GOOGLE_API_KEYS` (comma-separated). When one key
 * hits its rate/quota limit, the next key is used automatically — and the
 * working key becomes "sticky" so later calls start from it instead of
 * re-hitting the exhausted one. `GOOGLE_API_KEY` (single) is also accepted.
 */

export function geminiKeys(): string[] {
  const multi = process.env.GOOGLE_API_KEYS ?? "";
  const single = process.env.GOOGLE_API_KEY ?? "";
  const keys = [...multi.split(","), single].map((k) => k.trim()).filter(Boolean);
  return [...new Set(keys)]; // de-dupe, keep order
}

/** True for 429 / quota / resource-exhausted style errors worth switching keys for. */
export function isRateLimit(err: unknown): boolean {
  const e = err as { status?: number; code?: number; response?: { status?: number }; message?: string };
  const status = e?.status ?? e?.code ?? e?.response?.status;
  if (status === 429) return true;
  const msg = String(e?.message ?? err ?? "").toLowerCase();
  return /\b429\b|too many requests|resource_exhausted|rate.?limit|quota|exceeded/.test(msg);
}

let sticky = 0;

/**
 * Run `fn` with a Gemini key, rotating to the next key on a rate-limit error.
 * Non-rate-limit errors are thrown immediately. Throws if every key is limited
 * or none is configured.
 */
export async function withGeminiFailover<T>(fn: (apiKey: string) => Promise<T>): Promise<T> {
  const keys = geminiKeys();
  if (keys.length === 0) {
    throw new Error("No Gemini API key configured — set GOOGLE_API_KEYS (comma-separated) or GOOGLE_API_KEY.");
  }
  let lastErr: unknown;
  for (let i = 0; i < keys.length; i++) {
    const idx = (sticky + i) % keys.length;
    try {
      const result = await fn(keys[idx]);
      sticky = idx; // remember the key that worked
      return result;
    } catch (err) {
      lastErr = err;
      if (isRateLimit(err) && i < keys.length - 1) continue; // try the next key
      throw err;
    }
  }
  throw lastErr;
}

/**
 * Chat models in fallback order. `GEMINI_CHAT_MODEL` accepts one model or a
 * comma-separated list. Free-tier quotas are per model, so a list multiplies
 * the free capacity: when every key is rate-limited on one model, the next
 * model is tried.
 */
export function chatModels(): string[] {
  const raw = process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite,gemini-2.5-flash";
  const models = raw.split(",").map((m) => m.trim()).filter(Boolean);
  return [...new Set(models)];
}

/** True when a model is retired/unknown for this key, or temporarily overloaded (worth trying the next model). */
export function isModelUnavailable(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  const msg = String(e?.message ?? err ?? "").toLowerCase();
  if (e?.status === 404 || e?.status === 503) return true;
  return /\b(404|503)\b|no longer available|is not found|not supported for generatecontent|overloaded|service unavailable/.test(msg);
}

let stickyModel = 0;

/**
 * Run `fn` across models (outer loop) and keys (inner loop, via
 * withGeminiFailover). Moves to the next model only when every key is
 * rate-limited, or the model is unavailable. The model that worked stays
 * first for later calls.
 */
export async function withChatModelFailover<T>(fn: (model: string, apiKey: string) => Promise<T>): Promise<T> {
  const models = chatModels();
  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const idx = (stickyModel + i) % models.length;
    try {
      const result = await withGeminiFailover((apiKey) => fn(models[idx], apiKey));
      stickyModel = idx;
      return result;
    } catch (err) {
      lastErr = err;
      if ((isRateLimit(err) || isModelUnavailable(err)) && i < models.length - 1) continue;
      throw err;
    }
  }
  throw lastErr;
}
