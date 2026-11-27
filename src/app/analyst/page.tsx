"use client";
import { useRef, useState } from "react";
import type { Proposal } from "@/lib/types";

type Source = { type: "knowledge" | "web"; title: string; ref?: string };
type Msg = {
  role: "user" | "assistant";
  content: string;
  proposals?: (Proposal & { state?: "pending" | "done" | "declined" })[];
  sources?: Source[];
  pending?: boolean;
};

const SUGGEST = [
  "How are we tracking vs the base-case target?",
  "Which campaign should we cut and why?",
  "Where is the biggest funnel bottleneck?",
  "Benchmark our ₹131 CAC against other Indian college fests",
];

function renderMd(t: string) {
  const esc = t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
  const withMarks = esc.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const lines = withMarks.split("\n");
  let html = "", inList = false;
  for (const ln of lines) {
    if (/^\s*[-*•]\s+/.test(ln)) {
      if (!inList) { html += "<ul class='my-1 list-disc pl-5'>"; inList = true; }
      html += "<li>" + ln.replace(/^\s*[-*•]\s+/, "") + "</li>";
    } else {
      if (inList) { html += "</ul>"; inList = false; }
      if (ln.trim()) html += "<p class='mb-1.5'>" + ln + "</p>";
    }
  }
  if (inList) html += "</ul>";
  return html;
}

export default function AnalystPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  function scroll() { setTimeout(() => boxRef.current?.scrollTo(0, boxRef.current.scrollHeight), 20); }

  async function send(q?: string) {
    const question = (q ?? input).trim();
    if (!question || busy) return;
    setInput("");
    const history = msgs.map((m) => ({ role: m.role, content: m.content }));
    const next = [...msgs, { role: "user", content: question } as Msg, { role: "assistant", content: "", pending: true } as Msg];
    setMsgs(next); setBusy(true); scroll();
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ history, question }) });
      const data = await r.json();
      setMsgs((cur) => {
        const copy = [...cur];
        copy[copy.length - 1] = {
          role: "assistant",
          content: data.reply ?? data.error ?? "No response.",
          proposals: (data.proposals ?? []).map((p: Proposal) => ({ ...p, state: "pending" as const })),
          sources: data.sources ?? [],
        };
        return copy;
      });
    } catch {
      setMsgs((cur) => { const c = [...cur]; c[c.length - 1] = { role: "assistant", content: "Network error reaching the analyst." }; return c; });
    } finally { setBusy(false); scroll(); }
  }

  async function confirmProposal(mi: number, pi: number) {
    const p = msgs[mi].proposals![pi];
    if (p.kind === "task") {
      await fetch("/api/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...p, source: "analyst" }) });
    } else {
      await fetch("/api/campaigns", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: p.id, fields: p.fields }) });
    }
    setMsgs((cur) => cur.map((m, i) => i !== mi ? m : { ...m, proposals: m.proposals!.map((x, j) => j === pi ? { ...x, state: "done" } : x) }));
  }
  function declineProposal(mi: number, pi: number) {
    setMsgs((cur) => cur.map((m, i) => i !== mi ? m : { ...m, proposals: m.proposals!.map((x, j) => j === pi ? { ...x, state: "declined" } : x) }));
  }

  return (
    <div className="space-y-3">
      <div>
        <h1 className="font-display text-lg font-semibold">AI Growth Analyst</h1>
        <p className="text-sm text-muted">Hybrid RAG + live SQL + web search. Grounded in your data; asks before changing anything.</p>
      </div>

      <div className="card flex h-[68vh] flex-col overflow-hidden">
        <div ref={boxRef} className="flex-1 space-y-4 overflow-y-auto p-4">
          {msgs.length === 0 && (
            <div className="py-8 text-center text-sm text-muted">
              👋 Ask about performance, bottlenecks, or where to reallocate budget. I run SQL on your live data, pull the team&apos;s strategy notes, and search the web — then show my working.
            </div>
          )}
          {msgs.map((m, mi) => (
            <div key={mi} className={`flex gap-2.5 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              <div className={`grid h-7 w-7 flex-none place-items-center rounded-lg text-xs font-bold ${m.role === "user" ? "bg-subtle text-muted" : "bg-brand text-white"}`}>
                {m.role === "user" ? "you" : "GA"}
              </div>
              <div className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-[13.5px] ${m.role === "user" ? "bg-brand/15 text-brand" : "bg-subtle"}`}>
                {m.pending ? (
                  <span className="inline-flex gap-1"><Dot /><Dot d={0.15} /><Dot d={0.3} /></span>
                ) : (
                  <div dangerouslySetInnerHTML={{ __html: renderMd(m.content) }} />
                )}
                {m.proposals?.map((p, pi) => (
                  <div key={pi} className={`mt-2 rounded-lg border p-2.5 ${p.state === "done" ? "border-good bg-good/10" : p.state === "declined" ? "border-line opacity-60" : "border-dashed border-brand bg-brand/10"}`}>
                    {p.state === "done" ? (
                      <div className="text-xs font-semibold text-good">✓ {p.kind === "task" ? "Task added to board" : "Campaign updated"}</div>
                    ) : p.state === "declined" ? (
                      <div className="text-xs font-semibold text-muted">Declined</div>
                    ) : (
                      <>
                        <div className="mb-1 text-xs font-bold text-brand">📋 {p.kind === "task" ? "Proposed task — confirm to add" : `Proposed change to ${p.id}`}</div>
                        <div className="text-[12.5px] font-semibold">
                          {p.kind === "task" ? p.title : JSON.stringify(p.fields)}
                        </div>
                        {p.kind === "task" && <div className="mb-2 text-[11px] text-muted">{p.owner} · due {p.due_date ?? "—"} · {p.priority}</div>}
                        <div className="mt-2 flex gap-2">
                          <button onClick={() => confirmProposal(mi, pi)} className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white">Confirm</button>
                          <button onClick={() => declineProposal(mi, pi)} className="rounded-lg border border-line px-3 py-1 text-xs font-semibold">Decline</button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
                {!!m.sources?.length && (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-2">
                    {m.sources.map((s, si) => (
                      <span key={si} className="chip" style={{ background: "rgb(var(--subtle))", color: "rgb(var(--muted))" }}>
                        {s.type === "web" && s.ref ? <a href={s.ref} target="_blank" rel="noreferrer" className="hover:text-ink">🌐 {s.title.slice(0, 40)}</a> : `📄 ${s.title}`}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {msgs.length === 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pb-2">
            {SUGGEST.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded-full bg-brand/15 px-3 py-1.5 text-xs font-semibold text-brand">{s}</button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 border-t border-line p-3">
          <textarea
            value={input} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={1} placeholder="Ask about performance, bottlenecks, where to reallocate…"
            className="max-h-28 flex-1 resize-none rounded-lg border border-line bg-surface px-3 py-2 text-sm"
          />
          <button onClick={() => send()} disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "…" : "Send"}
          </button>
        </div>
      </div>
      <p className="rounded-lg bg-subtle px-3 py-2 text-xs text-muted">
        ⚠ The analyst answers from your live campaign data (SQL), the team&apos;s strategy notes (RAG), and the web (Tavily). It flags when the data can&apos;t answer and asks before creating tasks or changing campaigns.
      </p>
    </div>
  );
}

function Dot({ d = 0 }: { d?: number }) {
  return <span className="inline-block h-1.5 w-1.5 rounded-full bg-muted" style={{ animation: `pulse 1s ${d}s infinite` }} />;
}
