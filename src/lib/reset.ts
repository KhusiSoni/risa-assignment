import type { SupabaseClient } from "@supabase/supabase-js";
import { SEED_CAMPAIGNS, SEED_TARGETS, SEED_TASKS } from "./seed-data";

/** PostgREST "in" list: ("a","b") */
const inList = (ids: string[]) => `(${ids.map((id) => `"${id.replace(/"/g, '""')}"`).join(",")})`;

/**
 * Put campaigns, tasks and targets back to the starting data. Writes the
 * original rows first, then removes rows that were added later, so a failure
 * part-way never leaves a table empty. Source tables (src_*) and plan_meta are
 * never edited by the app and are not touched. Used by /api/reset and
 * `npm run reset-data`.
 */
export async function resetWorkingData(sb: SupabaseClient) {
  const now = new Date().toISOString();
  const run = async (label: string, p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) throw new Error(`${label}: ${error.message}`);
  };
  await run("restore campaigns", sb.from("campaigns").upsert(SEED_CAMPAIGNS.map((c) => ({ ...c, updated_at: now })), { onConflict: "id" }));
  await run("restore tasks", sb.from("tasks").upsert(SEED_TASKS, { onConflict: "id" }));
  await run("restore targets", sb.from("targets").upsert(SEED_TARGETS, { onConflict: "scenario" }));
  await run("remove added campaigns", sb.from("campaigns").delete().not("id", "in", inList(SEED_CAMPAIGNS.map((c) => c.id))));
  await run("remove added tasks", sb.from("tasks").delete().not("id", "in", inList(SEED_TASKS.map((t) => t.id))));
  await run("remove added targets", sb.from("targets").delete().not("scenario", "in", inList(SEED_TARGETS.map((t) => t.scenario))));
  return { campaigns: SEED_CAMPAIGNS.length, tasks: SEED_TASKS.length, targets: SEED_TARGETS.length };
}
