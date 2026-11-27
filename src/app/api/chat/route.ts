import { NextResponse } from "next/server";
import { runAnalyst, type ChatTurn } from "@/lib/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { history?: ChatTurn[]; question?: string };
    const question = (body.question ?? "").trim();
    if (!question) return NextResponse.json({ error: "Empty question" }, { status: 400 });
    const result = await runAnalyst(body.history ?? [], question);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message ?? "Analyst failed", reply: "Something went wrong reaching the analyst. Check that GOOGLE_API_KEY and the Supabase keys are set." },
      { status: 500 }
    );
  }
}
