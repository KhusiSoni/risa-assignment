/**
 * Ask the AI analyst from the terminal (same code path as the in-app chat) and
 * print each answer with the tools and SQL it used.
 * Usage: npm run ask -- "Did we hit the 2025 visitor goal? || And the registration goal?"
 * Questions separated by " || " form one conversation (tests follow-ups).
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import { runAnalyst, type ChatTurn } from "../src/lib/agent";
const qs = process.argv.slice(2).join(" ").split(" || ");
(async () => {
  const history: ChatTurn[] = [];
  for (const q of qs) {
    try {
      const r = await runAnalyst(history, q);
      console.log(`\n=== Q: ${q}\n${r.reply}`);
      r.toolTrace.forEach((t) => console.log(`   · ${t.tool}: ${String(t.input).replace(/\s+/g, " ").slice(0, 220)}`));
      history.push({ role: "user", content: q }, { role: "assistant", content: r.reply });
    } catch (e) { console.log(`\n=== Q: ${q}\nTHROWN: ${(e as Error).message.slice(0, 300)}`); }
  }
})();
