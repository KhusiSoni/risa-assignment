import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { resetWorkingData } from "@/lib/reset";

export const runtime = "nodejs";

/** Reset campaigns, tasks and targets to the starting data (see src/lib/reset.ts). */
export async function POST() {
  try {
    const counts = await resetWorkingData(supabaseAdmin());
    return NextResponse.json({ ok: true, ...counts });
  } catch (e) {
    return NextResponse.json({ error: `Reset failed (${(e as Error).message}). Your data may be partly reset; try again.` }, { status: 500 });
  }
}
