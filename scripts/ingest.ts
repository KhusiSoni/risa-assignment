/**
 * Ingest the strategy knowledge base into Supabase pgvector.
 * Usage: npm run ingest   (reads data/knowledge/*.md, embeds with Gemini, upserts to `documents`)
 */
import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { geminiKeys, withGeminiFailover } from "../src/lib/gemini";

loadEnv({ path: ".env.local" }); // prefer .env.local if present

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key || geminiKeys().length === 0) {
  console.error("Missing env. Need NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GOOGLE_API_KEYS (or GOOGLE_API_KEY) in .env.local");
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const embedModel = process.env.GEMINI_EMBED_MODEL || "text-embedding-004";
const embed = (chunks: string[]) =>
  withGeminiFailover((apiKey) => new GoogleGenerativeAIEmbeddings({ apiKey, model: embedModel }).embedDocuments(chunks));

/** Split markdown into ~900-char chunks on blank lines, keeping headings with their text. */
function chunk(text: string, max = 900): string[] {
  const blocks = text.split(/\n\s*\n/);
  const out: string[] = [];
  let cur = "";
  for (const b of blocks) {
    if ((cur + "\n\n" + b).length > max && cur) { out.push(cur.trim()); cur = b; }
    else { cur = cur ? cur + "\n\n" + b : b; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

async function main() {
  const dir = join(process.cwd(), "data", "knowledge");
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  console.log(`Found ${files.length} knowledge files.`);

  // clear existing docs so re-ingest is idempotent
  await sb.from("documents").delete().neq("id", -1);

  let total = 0;
  for (const file of files) {
    const raw = readFileSync(join(dir, file), "utf8");
    const title = raw.match(/^#\s+(.+)$/m)?.[1] ?? file;
    const chunks = chunk(raw);
    const vectors = await embed(chunks);
    const rows = chunks.map((content, i) => ({
      content,
      metadata: { source: file, title, chunk: i },
      embedding: vectors[i] as unknown as string, // supabase-js serializes number[] to the vector type
    }));
    const { error } = await sb.from("documents").insert(rows);
    if (error) { console.error(`  ✗ ${file}: ${error.message}`); process.exit(1); }
    total += rows.length;
    console.log(`  ✓ ${file} → ${rows.length} chunks`);
  }
  console.log(`Done. Ingested ${total} chunks.`);
}

main();
