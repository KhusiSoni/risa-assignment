"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Proposal } from "@/lib/types";
import { PageHead } from "@/components/ui";
import { IconSend } from "@/components/icons";

type Source = { type: "knowledge" | "web"; title: string; ref?: string };
type Trace = { tool: string; input: unknown };
type SlipState = "pending" | "working" | "done" | "dismissed" | "error";
type Slip = Proposal & { state: SlipState; err?: string };
type Msg = {
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
  failed?: boolean;
  proposals?: Slip[];
  sources?: Source[];
  trace?: Trace[];
};

const STARTERS: { q: string; uses: string }[] = [
  { q: "How are we tracking against the base-case target?", uses: "Live data" },
  { q: "Which campaign should we cut, and why?", uses: "Live data + strategy notes" },
  { q: "Where is the biggest drop in our funnel?", uses: "Live data + strategy notes" },
  { q: "How does our ₹131 cost per attendee compare with other Indian college fests?", uses: "Web" },
];

const TOOL_LABEL: Record<string, string> = {
  query_database: "Queried live data",
  retrieve_knowledge: "Searched strategy notes",
  web_search: "Searched the web",
  propose_task: "Drafted a task",
  propose_campaign_update: "Drafted a campaign change",
};

const FIELD_LABEL: Record<string, string> = {
  status: "Status",
  budget_inr: "Budget",
  spend_inr: "Spend",
  registrations: "Registrations",
  attendees: "Attendees",
};

/** Small, safe Markdown subset: escape first, then add bold, code, https links, headings and lists. */
function renderMarkdown(src: string) {
  const esc = src.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const inline = (s: string) =>
    s
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  let html = "";
  let list: "ul" | "ol" | null = null;
  const close = () => {
    if (list) html += `</${list}>`;
    list = null;
  };
  for (const raw of esc.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      if (list !== kind) {
        close();
        html += `<${kind}>`;
        list = kind;
      }
      html += `<li>${inline((bullet ?? numbered)![1])}</li>`;
    } else {
      close();
      if (heading) html += `<h4>${inline(heading[1])}</h4>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
  }
  close();
  return html;
}

const hostOf = (url?: string) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

function uniqueSources(list: Source[] = []) {
  const seen = new Set<string>();
  return list.filter((s) => {
    const k = `${s.type}|${s.title}|${s.ref ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export default function AnalystPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (msgs.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [input]);

  async function send(q?: string) {
    const question = (q ?? input).trim();
    if (!question || busy) return;
    setInput("");
    const history = msgs.filter((m) => !m.pending && !m.failed).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((cur) => [...cur, { role: "user", content: question }, { role: "assistant", content: "", pending: true }]);
    setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ history, question }),
      });
      const data = await r.json().catch(() => ({}));
      const reply: Msg = r.ok
        ? {
            role: "assistant",
            content: data.reply ?? "No answer came back.",
            proposals: ((data.proposals ?? []) as Proposal[]).map((p) => ({ ...p, state: "pending" as const })),
            sources: uniqueSources(data.sources),
            trace: data.toolTrace ?? [],
          }
        : {
            role: "assistant",
            failed: true,
            content: `The analyst couldn't answer (${data.error ?? `error ${r.status}`}). Check that the Gemini key and Supabase keys are set on the server, then try again.`,
          };
      setMsgs((cur) => [...cur.slice(0, -1), reply]);
    } catch {
      setMsgs((cur) => [
        ...cur.slice(0, -1),
        { role: "assistant", failed: true, content: "Couldn't reach the analyst. Check your connection and try again." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function updateSlip(mi: number, pi: number, patch: { state: SlipState; err?: string }) {
    setMsgs((cur) =>
      cur.map((m, i) =>
        i !== mi ? m : { ...m, proposals: m.proposals!.map((p, j) => (j === pi ? ({ ...p, ...patch } as Slip) : p)) }
      )
    );
  }

  async function approve(mi: number, pi: number) {
    const p = msgs[mi].proposals![pi];
    updateSlip(mi, pi, { state: "working", err: undefined });
    try {
      const r =
        p.kind === "task"
          ? await fetch("/api/tasks", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ title: p.title, owner: p.owner, due_date: p.due_date, priority: p.priority, source: "analyst" }),
            })
          : await fetch("/api/campaigns", {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ id: p.id, fields: p.fields }),
            });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `error ${r.status}`);
      updateSlip(mi, pi, { state: "done" });
    } catch (e) {
      updateSlip(mi, pi, { state: "error", err: (e as Error).message });
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-200px)] flex-col">
      <PageHead eyebrow="Ask" title="Growth analyst">
        Answers from live campaign data, the team&apos;s strategy notes and the web, and shows how it got there. Anything that changes
        your data waits for your approval.
      </PageHead>

      <div role="log" aria-live="polite" className="flex-1 space-y-8">
        {msgs.length === 0 && (
          <div>
            <div className="grid gap-px overflow-hidden rounded-[10px] border border-line bg-line sm:grid-cols-3">
              {[
                ["Live data", "Runs read-only SQL on campaigns, targets, the funnel and daily metrics."],
                ["Strategy notes", "Searches the team's growth model, channel playbook, five bets and KPI thresholds."],
                ["Web", "Looks up outside facts such as benchmark costs and other Mumbai college fests."],
              ].map(([t, d]) => (
                <div key={t} className="bg-surface p-4">
                  <div className="text-[14px] font-semibold">{t}</div>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{d}</p>
                </div>
              ))}
            </div>

            <div className="eyebrow mb-3 mt-8">Try asking</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button
                  key={s.q}
                  type="button"
                  onClick={() => send(s.q)}
                  className="panel group p-4 text-left transition-colors hover:border-accent/60"
                >
                  <div className="text-[14.5px] font-semibold leading-snug group-hover:text-accent">{s.q}</div>
                  <div className="eyebrow mt-2 text-[10px]">Uses · {s.uses}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {msgs.map((m, mi) =>
          m.role === "user" ? (
            <div key={mi} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-sunken px-4 py-2.5 text-[15px] leading-relaxed">{m.content}</div>
            </div>
          ) : (
            <article key={mi} className="min-w-0">
              <div className="eyebrow mb-2 flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Analyst
              </div>

              {m.pending ? (
                <div className="flex items-center gap-3 text-[14px] text-muted">
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="typing-dot" />
                    <span className="typing-dot" style={{ animationDelay: "0.15s" }} />
                    <span className="typing-dot" style={{ animationDelay: "0.3s" }} />
                  </span>
                  Working through the data
                </div>
              ) : m.failed ? (
                <p className="text-[14.5px] text-bad">{m.content}</p>
              ) : (
                <div className="answer" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
              )}

              {/* approval slips */}
              {m.proposals?.map((p, pi) => (
                <div key={pi} className="mt-4 max-w-[560px] rounded-[10px] border border-dashed border-accent/70 bg-accent/[0.05] p-4">
                  {p.state === "done" ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                      <span className="font-semibold">{p.kind === "task" ? "Task added to the board." : `Campaign ${p.id} updated.`}</span>
                      <Link href={p.kind === "task" ? "/tasks" : "/campaigns"} className="font-semibold text-accent underline underline-offset-2">
                        {p.kind === "task" ? "Open tasks" : "Open campaigns"}
                      </Link>
                    </div>
                  ) : p.state === "dismissed" ? (
                    <div className="text-[14px] text-muted">Dismissed. Nothing was changed.</div>
                  ) : (
                    <>
                      <div className="eyebrow text-accent">Needs your approval</div>
                      {p.kind === "task" ? (
                        <>
                          <div className="mt-1.5 text-[15px] font-semibold leading-snug">{p.title}</div>
                          <div className="mt-1 text-[13px] text-muted">
                            {p.owner} · {p.due_date ? `due ${p.due_date}` : "no due date"} · {p.priority} priority
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="mt-1.5 text-[15px] font-semibold">
                            Change campaign <span className="font-mono">{p.id}</span>
                          </div>
                          <ul className="mt-1.5 space-y-0.5 text-[13.5px]">
                            {Object.entries(p.fields).map(([k, v]) => (
                              <li key={k}>
                                <span className="text-muted">{FIELD_LABEL[k] ?? k}</span> → <span className="num font-semibold">{String(v)}</span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                      {p.state === "error" && <p className="mt-2 text-[13px] text-bad">Couldn&apos;t apply it: {p.err}</p>}
                      <div className="mt-3.5 flex gap-2">
                        <button type="button" onClick={() => approve(mi, pi)} disabled={p.state === "working"} className="btn btn-primary btn-sm">
                          {p.state === "working" ? "Applying…" : p.kind === "task" ? "Add to board" : "Apply change"}
                        </button>
                        <button type="button" onClick={() => updateSlip(mi, pi, { state: "dismissed" })} className="btn btn-quiet btn-sm">
                          Dismiss
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}

              {/* sources */}
              {!!m.sources?.length && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="eyebrow mr-1">Sources</span>
                  {m.sources.map((s, si) =>
                    s.type === "web" && s.ref?.startsWith("https://") ? (
                      <a
                        key={si}
                        href={s.ref}
                        target="_blank"
                        rel="noreferrer"
                        title={s.title}
                        className="max-w-[260px] truncate rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold hover:border-accent/60 hover:text-accent"
                      >
                        Web · {hostOf(s.ref)}
                      </a>
                    ) : (
                      <span key={si} title={s.ref} className="max-w-[300px] truncate rounded-full bg-sunken px-2.5 py-1 text-[12px] font-semibold">
                        Note · {s.title}
                      </span>
                    )
                  )}
                </div>
              )}

              {/* working */}
              {!!m.trace?.length && (
                <details className="group mt-3">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[12.5px] font-semibold text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                    <span className="transition-transform group-open:rotate-90" aria-hidden="true">
                      ›
                    </span>
                    How I answered · {m.trace.length} step{m.trace.length === 1 ? "" : "s"}
                  </summary>
                  <ol className="mt-2 space-y-2 border-l-2 border-line pl-4">
                    {m.trace.map((t, ti) => (
                      <li key={ti} className="text-[13px]">
                        <div className="font-semibold">{TOOL_LABEL[t.tool] ?? t.tool}</div>
                        {typeof t.input === "string" ? (
                          t.tool === "query_database" ? (
                            <pre className="mt-1 overflow-x-auto rounded-md bg-sunken p-2.5 font-mono text-[11.5px] leading-relaxed">{t.input}</pre>
                          ) : (
                            <div className="mt-0.5 text-muted">“{t.input}”</div>
                          )
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </article>
          )
        )}
        <div ref={endRef} />
      </div>

      {/* composer */}
      <div className="composer-dock z-20 -mx-4 mt-8 bg-gradient-to-t from-bg via-bg to-bg/0 px-4 pb-4 pt-6 lg:-mx-10 lg:px-10">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="panel flex items-end gap-2 p-2 shadow-lg shadow-black/[0.04] focus-within:border-accent/70"
        >
          <label htmlFor="ask" className="sr-only">
            Ask the analyst
          </label>
          <textarea
            id="ask"
            ref={boxRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            rows={1}
            placeholder="Ask about targets, channels, the funnel or where to move budget"
            className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] outline-none placeholder:text-muted"
          />
          <button type="submit" disabled={busy || !input.trim()} aria-label="Send question" className="btn btn-primary h-10 w-10 p-0">
            <IconSend size={18} />
          </button>
        </form>
        <p className="mt-2 px-1 text-[11.5px] text-muted">Enter to send · Shift+Enter for a new line</p>
      </div>
    </div>
  );
}
