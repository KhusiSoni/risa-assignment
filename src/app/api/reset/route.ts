import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { SEED_CAMPAIGNS, SEED_TARGETS, SEED_TASKS } from "@/lib/seed-data";

export const runtime = "nodejs";

/** PostgREST "in" list: ("a","b") */
const inList = (ids: string[]) => `(${ids.map((id) => `"${id.replace(/"/g, '""')}"`).join(",")})`;

/**
 * Reset the working data (campaigns, tasks, targets) to the original dataset.
 * Writes the original rows first, then removes rows that were added later, so a
 * failure part-way never leaves a table empty. The src_* source tables and the
 * historical summaries are read-only in the app and are not touched.
 */
export async function POST() {
  const sb = supabaseAdmin();
  const now = new Date().toISOString();
  try {
    const steps: [string, PromiseLike<{ error: { message: string } | null }>][] = [
      ["restore campaigns", sb.from("campaigns").upsert(SEED_CAMPAIGNS.map((c) => ({ ...c, updated_at: now })), { onConflict: "id" })],
      ["restore tasks", sb.from("tasks").upsert(SEED_TASKS, { onConflict: "id" })],
      ["restore targets", sb.from("targets").upsert(SEED_TARGETS, { onConflict: "scenario" })],
    ];
    for (const [label, p] of steps) {
      const { error } = await p;
      if (error) throw new Error(`${label}: ${error.message}`);
    }

    const extras: [string, PromiseLike<{ error: { message: string } | null }>][] = [
      ["remove added campaigns", sb.from("campaigns").delete().not("id", "in", inList(SEED_CAMPAIGNS.map((c) => c.id)))],
      ["remove added tasks", sb.from("tasks").delete().not("id", "in", inList(SEED_TASKS.map((t) => t.id)))],
      ["remove added targets", sb.from("targets").delete().not("scenario", "in", inList(SEED_TARGETS.map((t) => t.scenario)))],
    ];
    for (const [label, p] of extras) {
      const { error } = await p;
      if (error) throw new Error(`${label}: ${error.message}`);
    }

    return NextResponse.json({ ok: true, campaigns: SEED_CAMPAIGNS.length, tasks: SEED_TASKS.length, targets: SEED_TARGETS.length });
  } catch (e) {
    return NextResponse.json({ error: `Reset failed (${(e as Error).message}). Your data may be partly reset; try again.` }, { status: 500 });
  }
}
