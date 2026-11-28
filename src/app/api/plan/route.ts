import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

/** The 2026 plan timeline (plan_meta) and the scale / change / stop signals per bet (v_bet_signals). */
export async function GET() {
  const sb = supabaseAdmin();
  const [m, s] = await Promise.all([
    sb.from("plan_meta").select("*").eq("id", 1).maybeSingle(),
    sb.from("v_bet_signals").select("*").order("bet"),
  ]);
  const error = m.error || s.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ meta: m.data, signals: s.data });
}
