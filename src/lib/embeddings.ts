import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

let cached: GoogleGenerativeAIEmbeddings | null = null;

/** Gemini text-embedding-004 → 768-dim vectors (matches the pgvector column). */
export function embedder() {
  if (cached) return cached;
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey) throw new Error("Missing GOOGLE_API_KEY");
  cached = new GoogleGenerativeAIEmbeddings({
    apiKey,
    model: process.env.GEMINI_EMBED_MODEL || "text-embedding-004",
  });
  return cached;
}

export async function embedQuery(text: string): Promise<number[]> {
  return embedder().embedQuery(text);
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  return embedder().embedDocuments(texts);
}
