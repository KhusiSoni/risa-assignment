import { supabaseAdmin } from "./supabase";
import { embedQuery } from "./embeddings";

export type RetrievedDoc = {
  content: string;
  metadata: Record<string, unknown>;
  similarity: number;
};

/** Semantic retrieval over the strategy knowledge base (pgvector). */
export async function retrieveKnowledge(query: string, matchCount = 5): Promise<RetrievedDoc[]> {
  const embedding = await embedQuery(query);
  const { data, error } = await supabaseAdmin().rpc("match_documents", {
    query_embedding: embedding,
    match_count: matchCount,
    filter: {},
  });
  if (error) throw new Error(`match_documents failed: ${error.message}`);
  return (data ?? []) as RetrievedDoc[];
}
