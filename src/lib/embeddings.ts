import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { withGeminiFailover } from "./gemini";

/** Gemini text-embedding-004 → 768-dim vectors (matches the pgvector column). */
const model = () => process.env.GEMINI_EMBED_MODEL || "text-embedding-004";

export async function embedQuery(text: string): Promise<number[]> {
  return withGeminiFailover((apiKey) => new GoogleGenerativeAIEmbeddings({ apiKey, model: model() }).embedQuery(text));
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  return withGeminiFailover((apiKey) => new GoogleGenerativeAIEmbeddings({ apiKey, model: model() }).embedDocuments(texts));
}
