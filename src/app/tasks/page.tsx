"use client";
import { useEffect, useState } from "react";
import type { Task } from "@/lib/types";

const COLS: { key: Task["status"]; label: string }[] = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "In progress" },
  { key: "done", label: "Done" },
];
const prioColor: Record<string, string> = { high: "bad", med: "warn", low: "muted" };

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState("");

  async function refresh() {
    const r = await fetch("/api/tasks");
    if (!r.ok) { setErr((await r.json()).error ?? "Load failed"); return; }
    setTasks(await r.json());
  }
  useEffect(() => { refresh(); }, []);

  async function patch(id: string, fields: Partial<Task>) {
    setTasks((ts) => ts!.map((t) => (t.id === id ? { ...t, ...fields } : t)));
    await fetch("/api/tasks", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, fields }) });
  }
  async function remove(id: string) {
    setTasks((ts) => ts!.filter((t) => t.id !== id));
    await fetch(`/api/tasks?id=${id}`, { method: "DELETE" });
  }
  async function add(form: FormData) {
    const body = { title: form.get("title"), owner: form.get("owner"), due_date: form.get("due_date"), priority: form.get("priority") };
    const r = await fetch("/api/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) { setAdding(false); refresh(); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="font-display text-lg font-semibold">Execution board</h1>
          <p className="text-sm text-muted">Tasks, owners &amp; deadlines. The AI Analyst can add here with your confirmation.</p>
        </div>
        <div className="flex-1" />
        <button onClick={() => setAdding((v) => !v)} className="rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white">+ Task</button>
      </div>

      {adding && (
        <form action={add} className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <input name="title" placeholder="Task" required className="col-span-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm sm:col-span-4" />
          <input name="owner" placeholder="Owner" defaultValue="Unassigned" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <input name="due_date" type="date" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <select name="priority" defaultValue="med" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm">
            <option>high</option><option>med</option><option>low</option>
          </select>
          <button className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">Add</button>
        </form>
      )}

      {err && <div className="card p-4 text-sm text-bad">{err}</div>}
      {!tasks && !err && <div className="card p-6 text-sm text-muted">Loading…</div>}

      {tasks && (
        <div className="grid gap-3 md:grid-cols-3">
          {COLS.map((col) => {
            const items = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="rounded-xl bg-subtle p-2.5">
                <h3 className="mb-2 flex justify-between px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <span>{col.label}</span><span>{items.length}</span>
                </h3>
                {items.length === 0 && <div className="px-1 py-2 text-xs text-muted">—</div>}
                {items.map((t) => (
                  <div key={t.id} className="card mb-2 p-3">
                    <div className="text-[13px] font-semibold">{t.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: `rgb(var(--${prioColor[t.priority]}))` }} />
                      {t.priority} · {t.owner} · due {t.due_date ?? "—"}
                      {t.source === "analyst" && <span className="chip" style={{ background: "rgb(var(--brand) / 0.15)", color: "rgb(var(--brand))" }}>AI</span>}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <select value={t.status} onChange={(e) => patch(t.id, { status: e.target.value as Task["status"] })}
                        className="rounded border border-line bg-surface px-1.5 py-1 text-xs">
                        {COLS.map((c) => <option key={c.key} value={c.key}>{c.key}</option>)}
                      </select>
                      <button onClick={() => remove(t.id)} className="text-xs text-muted hover:text-bad">delete</button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
