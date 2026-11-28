/**
 * Load the original Attendee dataset (data/raw/Attendee Dataset.xlsx) into the
 * src_* tables created by supabase/dataset.sql.
 *
 * Usage: npm run load-dataset            (load into Supabase)
 *        npm run load-dataset -- --dry  (parse + dedupe only, no database writes)
 *
 * - Removes import-retry duplicates by each sheet's stable ID (dataset "Read me").
 * - Spreadsheet timestamps are IST wall-clock values; they are stored with +05:30.
 * - Idempotent: each table is cleared and reloaded, then row counts are verified.
 */
import { config as loadEnv } from "dotenv";
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";

loadEnv({ path: ".env.local" });
loadEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const FILE = args.find((a) => !a.startsWith("--")) ?? "data/raw/Attendee Dataset.xlsx";

type Kind = "s" | "i" | "b" | "d" | "t"; // string, integer, boolean, date, IST timestamp
type Spec = { sheet: string; table: string; key: string; cols: Record<string, Kind> };

const SPECS: Spec[] = [
  {
    sheet: "Event", table: "src_event", key: "event_name",
    cols: { event_name: "s", history_start: "d", history_end: "d", event_starts_at: "t", event_ends_at: "t", timezone: "s", currency: "s", fictional: "b" },
  },
  {
    sheet: "Targets", table: "src_targets", key: "target_version",
    cols: { target_version: "s", effective_at: "t", identified_external_people_goal: "i", registration_goal: "i", unique_external_visitors_goal: "i", marketing_budget_inr: "i" },
  },
  {
    sheet: "Campaigns", table: "src_campaigns", key: "campaign_id",
    cols: { campaign_id: "s", campaign_name: "s", channel: "s", target_audience: "s", objective: "s", owner_id: "s", owner_name: "s", created_at: "t", planned_start_at: "t", planned_end_at: "t" },
  },
  {
    sheet: "Daily Marketing", table: "src_campaign_daily", key: "activity_id",
    cols: { activity_id: "s", campaign_id: "s", campaign_name: "s", owner_name: "s", activity_date: "d", impressions: "i", clicks: "i", reported_reach: "i", landing_page_sessions: "i", registration_starts: "i", marketing_spend_inr: "i", platform: "s" },
  },
  {
    sheet: "People", table: "src_people", key: "person_id",
    cols: { person_id: "s", person_name: "s", person_type: "s", first_seen_at: "t", first_touch_source: "s", first_campaign_id: "s", first_campaign_name: "s", owner_name: "s" },
  },
  {
    sheet: "Interest and Engagement", table: "src_interactions", key: "interaction_id",
    cols: { interaction_id: "s", person_id: "s", person_name: "s", campaign_id: "s", campaign_name: "s", occurred_at: "t", event_type: "s", detail: "s" },
  },
  {
    sheet: "Registrations", table: "src_registrations", key: "registration_id",
    cols: { registration_id: "s", person_id: "s", person_name: "s", campaign_id: "s", campaign_name: "s", registered_at: "t" },
  },
  {
    sheet: "Registration History", table: "src_registration_history", key: "history_id",
    cols: { history_id: "s", registration_id: "s", person_id: "s", campaign_id: "s", campaign_name: "s", effective_at: "t", status: "s" },
  },
  {
    sheet: "Check-ins", table: "src_checkins", key: "event_id",
    cols: { event_id: "s", person_id: "s", person_name: "s", registration_id: "s", campaign_id: "s", campaign_name: "s", occurred_at: "t", result: "s", verification: "s", source: "s" },
  },
];

const pad = (n: number) => String(n).padStart(2, "0");

/** Unwrap ExcelJS cell objects (formula results, rich text, hyperlinks). */
function raw(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    const o = v as any;
    if ("result" in o) return raw(o.result);
    if ("richText" in o) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("text" in o) return o.text;
    return null;
  }
  return v;
}

/**
 * ExcelJS reads spreadsheet dates as UTC instants carrying the sheet's wall-clock
 * value, so the UTC fields ARE the IST wall-clock time.
 */
function convert(v: unknown, kind: Kind): string | number | boolean | null {
  if (v === null || v === undefined || v === "") return null;
  switch (kind) {
    case "s":
      return String(v).trim() || null;
    case "i": {
      const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
      return Number.isFinite(n) ? Math.round(n) : null;
    }
    case "b":
      return typeof v === "boolean" ? v : /^(true|1|yes)$/i.test(String(v));
    case "d":
    case "t": {
      if (v instanceof Date) {
        const d = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
        if (kind === "d") return d;
        return `${d}T${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}+05:30`;
      }
      const s = String(v).trim(); // already ISO text (CSV-style)
      if (kind === "d") return s.slice(0, 10);
      return /[+-]\d{2}:?\d{2}$|Z$/.test(s) ? s : `${s.replace(" ", "T")}+05:30`;
    }
  }
}

function readSheet(wb: ExcelJS.Workbook, spec: Spec) {
  const ws = wb.getWorksheet(spec.sheet);
  if (!ws) throw new Error(`Sheet "${spec.sheet}" not found in ${FILE}`);
  const header: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, col) => (header[col] = String(raw(c.value) ?? "").trim()));
  for (const col of Object.keys(spec.cols)) {
    if (!header.includes(col)) throw new Error(`Sheet "${spec.sheet}" is missing column "${col}"`);
  }

  const byKey = new Map<string, Record<string, unknown>>();
  let rawRows = 0;
  let conflicting = 0;
  ws.eachRow({ includeEmpty: false }, (row, r) => {
    if (r === 1) return;
    const rec: Record<string, unknown> = {};
    let any = false;
    header.forEach((name, col) => {
      if (!name || !(name in spec.cols)) return;
      const val = convert(raw(row.getCell(col).value), spec.cols[name]);
      if (val !== null) any = true;
      rec[name] = val;
    });
    if (!any) return;
    rawRows++;
    const k = rec[spec.key];
    if (k === null || k === undefined) throw new Error(`${spec.sheet} row ${r}: empty key ${spec.key}`);
    const prev = byKey.get(String(k));
    if (prev) {
      if (JSON.stringify(prev) !== JSON.stringify(rec)) conflicting++;
      return; // exact import-retry copy: keep the first
    }
    byKey.set(String(k), rec);
  });
  return { rows: [...byKey.values()], rawRows, conflicting };
}

async function main() {
  console.log(`Reading ${FILE} ...`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);

  if (DRY) {
    for (const spec of SPECS) {
      const { rows, rawRows, conflicting } = readSheet(wb, spec);
      console.log(`${spec.table.padEnd(26)} ${String(rows.length).padStart(6)} rows (raw ${rawRows}, conflicting dupes ${conflicting})  e.g. ${JSON.stringify(rows[0]).slice(0, 160)}`);
    }
    return;
  }

  // Clear in reverse order, load in order.
  for (const spec of [...SPECS].reverse()) {
    const { error } = await sb.from(spec.table).delete().not(spec.key, "is", null);
    if (error) throw new Error(`Clearing ${spec.table}: ${error.message}. Did you run supabase/dataset.sql?`);
  }

  for (const spec of SPECS) {
    const { rows, rawRows, conflicting } = readSheet(wb, spec);
    for (let i = 0; i < rows.length; i += 1000) {
      const { error } = await sb.from(spec.table).upsert(rows.slice(i, i + 1000), { onConflict: spec.key });
      if (error) throw new Error(`Loading ${spec.table}: ${error.message}`);
    }
    const { count, error } = await sb.from(spec.table).select("*", { count: "exact", head: true });
    if (error) throw new Error(`Counting ${spec.table}: ${error.message}`);
    const dupes = rawRows - rows.length;
    const ok = count === rows.length;
    console.log(
      `${ok ? "✓" : "✗"} ${spec.table.padEnd(26)} ${String(count).padStart(6)} rows` +
        (dupes ? `  (${dupes} duplicate${dupes > 1 ? "s" : ""} removed${conflicting ? `, ${conflicting} with differing content` : ""})` : "")
    );
    if (!ok) throw new Error(`${spec.table}: expected ${rows.length} rows, found ${count}`);
  }

  const { data, error } = await sb.from("v_campaign_funnel_2025").select("verified_attendees,registrants,spend_inr");
  if (error) throw new Error(`Checking v_campaign_funnel_2025: ${error.message}`);
  const sum = (k: string) => (data ?? []).reduce((s, r: any) => s + Number(r[k] ?? 0), 0);
  console.log(
    `\nCheck: ${sum("verified_attendees")} verified external attendees, ${sum("registrants")} external registrants, ₹${sum("spend_inr").toLocaleString("en-IN")} net spend.`
  );
  console.log("Done.");
}

main().catch((e) => {
  console.error(`\nFailed: ${(e as Error).message}`);
  process.exit(1);
});
