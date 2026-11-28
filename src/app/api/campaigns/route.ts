import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

/** Columns a client (or a confirmed analyst proposal) may write. Computed progress fields are read-only. */
const EDITABLE = [
  "name", "channel", "owner", "status", "bet",
  "budget_inr", "spend_inr", "registrations", "attendees",
  "target_registrations", "target_attendees", "show_up_rate", "start_date", "end_date",
  "reg_last_7d", "sessions", "colleges_signed", "group_registrations", "messages_sent", "opt_outs", "confirmed_48h", "cancellations",
] as const;

function pickEditable(fields: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE) if (k in fields) out[k] = fields[k];
  return out;
}

/** Campaigns with computed 2026 progress (pace, projections, status) from v_campaign_progress. */
export async function GET() {
  const { data, error } = await supabaseAdmin()
    .from("v_campaign_progress")
    .select("*")
    .order("bet", { ascending: true, nullsFirst: false })
    .order("id", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const body = await req.json();
  const row = {
    id: body.id ?? "C" + Date.now().toString(36),
    name: body.name ?? "New campaign",
    channel: body.channel ?? "new",
    owner: body.owner ?? "Unassigned",
    status: body.status ?? "planned",
    ...pickEditable(body),
  };
  const { error } = await supabaseAdmin().from("campaigns").insert(row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(row);
}

export async function PATCH(req: Request) {
  const { id, fields } = await req.json();
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const update = pickEditable(fields);
  if (!Object.keys(update).length) return NextResponse.json({ error: "No editable fields in the update" }, { status: 400 });
  const { error } = await supabaseAdmin()
    .from("campaigns")
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const { error } = await supabaseAdmin().from("campaigns").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
