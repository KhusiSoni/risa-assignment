/**
 * Ingest the strategy knowledge base into Supabase pgvector.
 * Usage: npm run ingest   (reads data/knowledge/*.md, embeds with Gemini, upserts to `documents`)
 */
import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { geminiKeys } from "../src/lib/gemini";
import { embedDocuments } from "../src/lib/embeddings";

loadEnv({ path: ".env.local" }); // prefer .env.local if present

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key || geminiKeys().length === 0) {
  console.error("Missing env. Need NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GOOGLE_API_KEYS (or GOOGLE_API_KEY) in .env.local");
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const embed = (chunks: string[]) => embedDocuments(chunks);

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

  // Embed everything first, so a failure (e.g. quota) leaves the existing docs untouched.
  const rows: { content: string; metadata: Record<string, unknown>; embedding: string }[] = [];
  for (const file of files) {
    const raw = readFileSync(join(dir, file), "utf8");
    const title = raw.match(/^#\s+(.+)$/m)?.[1] ?? file;
    const chunks = chunk(raw);
    const vectors = await embed(chunks);
    chunks.forEach((content, i) =>
      rows.push({
        content,
        metadata: { source: file, title, chunk: i },
        embedding: vectors[i] as unknown as string, // supabase-js serializes number[] to the vector type
      })
    );
    console.log(`  ✓ ${file} → ${chunks.length} chunks embedded`);
  }

  // Then replace the old docs (clear + insert keeps re-ingest idempotent).
  const del = await sb.from("documents").delete().neq("id", -1);
  if (del.error) { console.error(`  ✗ clearing documents: ${del.error.message}`); process.exit(1); }
  const { error } = await sb.from("documents").insert(rows);
  if (error) { console.error(`  ✗ inserting documents: ${error.message}`); process.exit(1); }
  console.log(`Done. Ingested ${rows.length} chunks.`);
}

main();
