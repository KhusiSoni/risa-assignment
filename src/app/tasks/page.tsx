"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { Task } from "@/lib/types";
import { Notice, PageHead } from "@/components/ui";
import { IconArrowRight, IconPlus, IconTrash } from "@/components/icons";
import { ResetDemoButton } from "@/components/ResetDemoButton";

const COLS: { key: Task["status"]; label: string; empty: string }[] = [
  { key: "todo", label: "To do", empty: "Nothing waiting." },
  { key: "doing", label: "In progress", empty: "Nothing in flight." },
  { key: "done", label: "Done", empty: "Nothing finished yet." },
];

const NEXT: Record<Task["status"], { to: Task["status"]; label: string }> = {
  todo: { to: "doing", label: "Start" },
  doing: { to: "done", label: "Mark done" },
  done: { to: "todo", label: "Reopen" },
};

const PRIORITY: Record<Task["priority"], { bars: number; label: string }> = {
  high: { bars: 3, label: "High" },
  med: { bars: 2, label: "Medium" },
  low: { bars: 1, label: "Low" },
};

function PriorityBars({ level }: { level: Task["priority"] }) {
  const { bars } = PRIORITY[level];
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true" className="flex-none">
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={i * 5}
          y={8 - i * 4}
          width="3.4"
          height={4 + i * 4}
          rx="1"
          fill={i < bars ? "rgb(var(--ink))" : "rgb(var(--line))"}
        />
      ))}
    </svg>
  );
}

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dueLabel = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

async function api(method: string, body?: unknown, query = "") {
  const r = await fetch(`/api/tasks${query}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const today = todayISO();

  async function load() {
    try {
      setTasks((await api("GET")) as Task[]);
      setLoadErr("");
    } catch (e) {
      setLoadErr((e as Error).message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function move(t: Task, status: Task["status"]) {
    setTasks((ts) => ts && ts.map((x) => (x.id === t.id ? { ...x, status } : x)));
    try {
      await api("PATCH", { id: t.id, fields: { status } });
      setActionErr("");
    } catch (e) {
      setActionErr(`Couldn't move "${t.title}": ${(e as Error).message}`);
      load();
    }
  }

  async function remove(t: Task) {
    setConfirmId(null);
    setTasks((ts) => ts && ts.filter((x) => x.id !== t.id));
    try {
      await api("DELETE", undefined, `?id=${encodeURIComponent(t.id)}`);
      setActionErr("");
    } catch (e) {
      setActionErr(`Couldn't delete "${t.title}": ${(e as Error).message}`);
      load();
    }
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api("POST", {
        title: String(f.get("title") ?? "").trim(),
        owner: String(f.get("owner") ?? "").trim() || "Unassigned",
        due_date: f.get("due_date") || null,
        priority: f.get("priority"),
      });
      setAdding(false);
      setActionErr("");
      load();
    } catch (err) {
      setActionErr(`Couldn't add the task: ${(err as Error).message}`);
    }
  }

  const open = tasks?.filter((t) => t.status !== "done") ?? [];
  const overdue = open.filter((t) => t.due_date && t.due_date < today).length;

  return (
    <div>
      <PageHead
        eyebrow="Execution"
        title="Task board"
        actions={
          <>
            <ResetDemoButton onDone={load} />
            <button type="button" onClick={() => setAdding((v) => !v)} className="btn btn-primary" aria-expanded={adding}>
              <IconPlus size={17} />
              New task
            </button>
          </>
        }
      >
        Owners and deadlines for the growth plan. Tasks the analyst suggests land here once you approve them.
      </PageHead>

      {tasks && (
        <p className="-mt-3 mb-6 text-[14px] text-muted">
          <span className="font-semibold text-ink">{open.length}</span> open
          {overdue > 0 && (
            <>
              {" "}· <span className="font-semibold text-bad">{overdue} overdue</span>
            </>
          )}
        </p>
      )}

      {adding && (
        <form onSubmit={add} className="panel mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[2.4fr_1.2fr_1fr_1fr_auto] lg:items-end">
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="new-title" className="label">
              Task
            </label>
            <input id="new-title" name="title" required placeholder="e.g. Brief ambassadors on referral codes" className="field" />
          </div>
          <div>
            <label htmlFor="new-owner" className="label">
              Owner
            </label>
            <input id="new-owner" name="owner" placeholder="Unassigned" className="field" />
          </div>
          <div>
            <label htmlFor="new-due" className="label">
              Due
            </label>
            <input id="new-due" name="due_date" type="date" className="field" />
          </div>
          <div>
            <label htmlFor="new-priority" className="label">
              Priority
            </label>
            <select id="new-priority" name="priority" defaultValue="med" className="field">
              <option value="high">High</option>
              <option value="med">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary">
              Add task
            </button>
            <button type="button" onClick={() => setAdding(false)} className="btn btn-quiet">
              Cancel
            </button>
          </div>
        </form>
      )}

      {actionErr && (
        <div className="mb-6">
          <Notice title="That change didn't go through">{actionErr}</Notice>
        </div>
      )}
      {loadErr && (
        <Notice title="Couldn't load tasks">
          {loadErr}. Check the Supabase environment variables and that seed.sql has run.
        </Notice>
      )}
      {!tasks && !loadErr && <div className="panel p-6 text-[14px] text-muted">Loading tasks…</div>}

      {tasks && (
        <div className="grid gap-6 md:grid-cols-3 md:gap-4">
          {COLS.map((col) => {
            const items = tasks.filter((t) => t.status === col.key);
            return (
              <section key={col.key} aria-labelledby={`col-${col.key}`} className="min-w-0">
                <h2 id={`col-${col.key}`} className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
                  <span className="h-display text-[22px]">{col.label}</span>
                  <span className="num font-mono text-[12px] text-muted">{items.length}</span>
                </h2>
                {items.length === 0 && <p className="py-3 text-[13px] text-muted">{col.empty}</p>}
                <ul className="space-y-3">
                  {items.map((t) => {
                    const late = t.status !== "done" && !!t.due_date && t.due_date < today;
                    const next = NEXT[t.status];
                    return (
                      <li key={t.id} className="panel p-4">
                        <div className={`text-[14.5px] font-semibold leading-snug ${t.status === "done" ? "text-muted line-through decoration-line" : ""}`}>
                          {t.title}
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted">
                          <span className="inline-flex items-center gap-1.5 text-ink">
                            <PriorityBars level={t.priority} />
                            {PRIORITY[t.priority].label}
                          </span>
                          <span>{t.owner}</span>
                          {t.due_date && (
                            <span className={`font-mono text-[11.5px] ${late ? "font-semibold text-bad" : ""}`}>
                              {late ? "Overdue · " : "Due "}
                              {dueLabel(t.due_date)}
                            </span>
                          )}
                          {t.source === "analyst" && (
                            <span className="rounded-full bg-accent/10 px-2 py-[2px] text-[11px] font-semibold text-accent">From analyst</span>
                          )}
                        </div>
                        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-line pt-3">
                          <button type="button" onClick={() => move(t, next.to)} className="btn btn-quiet btn-sm">
                            {next.label}
                            {t.status !== "done" && <IconArrowRight size={15} />}
                          </button>
                          {confirmId === t.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button type="button" onClick={() => remove(t)} className="btn btn-danger btn-sm">
                                Delete
                              </button>
                              <button type="button" onClick={() => setConfirmId(null)} className="btn btn-quiet btn-sm">
                                Keep
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(t.id)}
                              aria-label={`Delete ${t.title}`}
                              className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-bad"
                            >
                              <IconTrash size={16} />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
