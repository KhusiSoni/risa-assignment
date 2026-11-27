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
