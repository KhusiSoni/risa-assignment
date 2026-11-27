"use client";
import { useEffect, useState } from "react";
import type { Campaign } from "@/lib/types";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export default function CampaignsPage() {
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);

  async function refresh() {
    const r = await fetch("/api/campaigns");
    if (!r.ok) { setErr((await r.json()).error ?? "Load failed"); return; }
    setRows(await r.json());
  }
  useEffect(() => { refresh(); }, []);

  async function patch(id: string, fields: Partial<Campaign>) {
    setRows((rs) => rs!.map((r) => (r.id === id ? { ...r, ...fields } : r)));
    await fetch("/api/campaigns", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, fields }) });
  }
  async function remove(id: string) {
    setRows((rs) => rs!.filter((r) => r.id !== id));
    await fetch(`/api/campaigns?id=${id}`, { method: "DELETE" });
  }
  async function add(form: FormData) {
    const body = {
      name: form.get("name"), channel: form.get("channel"), owner: form.get("owner"),
      status: form.get("status"), budget_inr: Number(form.get("budget_inr")) || 0,
    };
    const r = await fetch("/api/campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) { setAdding(false); refresh(); }
  }

  const cac = (c: Campaign) => (c.attendees ? c.spend_inr / c.attendees : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="font-display text-lg font-semibold">Campaigns</h1>
          <p className="text-sm text-muted">Edit spend / attendees / status — the dashboard recomputes from these rows.</p>
        </div>
        <div className="flex-1" />
        <button onClick={() => setAdding((v) => !v)} className="rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white">+ Campaign</button>
      </div>

      {adding && (
        <form action={add} className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-5">
          <input name="name" placeholder="Name" required className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <input name="channel" placeholder="Channel" defaultValue="new" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <input name="owner" placeholder="Owner" defaultValue="Unassigned" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <select name="status" defaultValue="planned" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm">
            <option>planned</option><option>active</option><option>paused</option>
          </select>
          <input name="budget_inr" type="number" placeholder="Budget ₹" className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
          <button className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white sm:col-span-5 sm:w-28">Add</button>
        </form>
      )}

      {err && <div className="card p-4 text-sm text-bad">{err} — check your Supabase env vars and that seed.sql ran.</div>}
      {!rows && !err && <div className="card p-6 text-sm text-muted">Loading…</div>}

      {rows && (
        <div className="scroll-x card">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr className="bg-subtle text-[11px] uppercase tracking-wide text-muted">
                {["Campaign", "Channel", "Owner", "Status", "Budget ₹", "Spend ₹", "Regs", "Attendees", "CAC", ""].map((h, i) => (
                  <th key={i} className={`px-3 py-2.5 ${i >= 4 && i <= 8 ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{c.name}</td>
                  <td className="px-3 py-2 text-muted">{c.channel}</td>
                  <td className="px-3 py-2">{c.owner}</td>
                  <td className="px-3 py-2">
                    <select value={c.status} onChange={(e) => patch(c.id, { status: e.target.value as Campaign["status"] })}
                      className="rounded border border-line bg-surface px-1.5 py-1 text-xs">
                      <option value="active">active</option><option value="paused">paused</option><option value="planned">planned</option>
                    </select>
                  </td>
                  {(["budget_inr", "spend_inr", "registrations", "attendees"] as const).map((f) => (
                    <td key={f} className="px-3 py-2 text-right">
                      <input type="number" value={c[f]} onChange={(e) => patch(c.id, { [f]: Number(e.target.value) } as Partial<Campaign>)}
                        className="tnum w-24 rounded border border-line bg-surface px-1.5 py-1 text-right text-xs" />
                    </td>
                  ))}
                  <td className="tnum px-3 py-2 text-right font-bold">{c.attendees ? inr(cac(c)) : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => remove(c.id)} className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-bad">✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
