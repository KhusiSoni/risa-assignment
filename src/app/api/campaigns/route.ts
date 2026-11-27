import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function GET() {
  const { data, error } = await supabaseAdmin().from("campaigns").select("*").order("attendees", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const body = await req.json();
  const id = body.id ?? "C" + Date.now().toString(36);
  const row = {
    id,
    name: body.name ?? "New campaign",
    channel: body.channel ?? "new",
    owner: body.owner ?? "Unassigned",
    status: body.status ?? "planned",
    budget_inr: body.budget_inr ?? 0,
    spend_inr: body.spend_inr ?? 0,
    registrations: body.registrations ?? 0,
    attendees: body.attendees ?? 0,
  };
  const { error } = await supabaseAdmin().from("campaigns").insert(row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(row);
}

export async function PATCH(req: Request) {
  const { id, fields } = await req.json();
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const { error } = await supabaseAdmin()
    .from("campaigns")
    .update({ ...fields, updated_at: new Date().toISOString() })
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
