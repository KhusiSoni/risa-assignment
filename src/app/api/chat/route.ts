import { NextResponse } from "next/server";
import { runAnalyst, type ChatTurn } from "@/lib/agent";
import { isRateLimit } from "@/lib/gemini";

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
    const message = (e as Error).message ?? "Analyst failed";
    if (isRateLimit(e)) {
      return NextResponse.json(
        {
          error: message,
          reply:
            "The AI analyst has used up its Gemini API quota for now (every configured key is rate-limited). Wait a minute and retry; if it persists, the daily free-tier limit is reached — add another key to GOOGLE_API_KEYS or enable billing on the Gemini project.",
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      {
        error: message,
        reply: "Something went wrong reaching the analyst. Check that GOOGLE_API_KEYS and the Supabase keys are set, then retry.",
      },
      { status: 500 }
    );
  }
}
