import { withGeminiFailover } from "./gemini";

/**
 * Embeddings via Google's REST `batchEmbedContents` endpoint.
 *
 * We call REST directly (instead of @langchain/google-genai) so we can pass
 * `outputDimensionality` — `gemini-embedding-001` defaults to 3072 dims, but the
 * pgvector column is vector(768). Cosine distance (vector_cosine_ops) is
 * scale-invariant, so reduced-dimension vectors need no normalization here.
 */
const MODEL = () => process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const DIM = () => Number(process.env.GEMINI_EMBED_DIM || "768");
const BASE = "https://generativelanguage.googleapis.com/v1beta";

async function embedBatch(apiKey: string, texts: string[]): Promise<number[][]> {
  const model = MODEL();
  const res = await fetch(`${BASE}/models/${model}:batchEmbedContents?key=${apiKey}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        outputDimensionality: DIM(),
      })),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    // Surface status so withGeminiFailover()/isRateLimit() can rotate keys on 429.
    const err = new Error(`Embedding request failed (${res.status}): ${body.slice(0, 300)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const json = (await res.json()) as { embeddings?: { values?: number[] }[] };
  const embs = (json.embeddings ?? []).map((e) => e.values ?? []);
  if (embs.length !== texts.length || embs.some((v) => !v.length)) {
    throw new Error("Embedding response was missing one or more vectors.");
  }
  return embs;
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  return withGeminiFailover((apiKey) => embedBatch(apiKey, texts));
}

export async function embedQuery(text: string): Promise<number[]> {
  const [v] = await embedDocuments([text]);
  return v;
}
