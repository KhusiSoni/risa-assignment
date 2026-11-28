"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Campaign } from "@/lib/types";
import { cac, cacHealth, fmt, inr, lakh, liveTotals } from "@/lib/metrics";
import { Notice, PageHead, StatusChip, type Tone } from "@/components/ui";
import { IconPlus, IconTrash } from "@/components/icons";
import { ResetDemoButton } from "@/components/ResetDemoButton";

type NumField = "budget_inr" | "spend_inr" | "registrations" | "attendees";
const NUM_FIELDS: { key: NumField; label: string }[] = [
  { key: "budget_inr", label: "Budget ₹" },
  { key: "spend_inr", label: "Spend ₹" },
  { key: "registrations", label: "Registrations" },
  { key: "attendees", label: "Attendees" },
];
const STATUSES: Campaign["status"][] = ["active", "paused", "planned"];
const HEALTH: Record<"good" | "warn" | "bad", string> = { good: "Efficient", warn: "Watch", bad: "Costly" };
const BASE_CAC = 107; // 2026 base-case cost per attendee (targets table)
const HIST_CAC = 142; // 2025 actual, campaign-attributed

type SaveState = { kind: "idle" | "saving" | "saved" | "error"; msg?: string };

async function api(method: string, body?: unknown, query = "") {
  const r = await fetch(`/api/campaigns${query}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export default function CampaignsPage() {
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const saved = useRef<Record<string, Campaign>>({});

  async function load() {
    try {
      const data = (await api("GET")) as Campaign[];
      setRows(data);
      saved.current = Object.fromEntries(data.map((c) => [c.id, c]));
      setLoadErr("");
    } catch (e) {
      setLoadErr((e as Error).message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function persist(id: string, fields: Partial<Campaign>) {
    setSave({ kind: "saving" });
    try {
      await api("PATCH", { id, fields });
      saved.current[id] = { ...saved.current[id], ...fields };
      setSave({ kind: "saved" });
    } catch (e) {
      setSave({ kind: "error", msg: (e as Error).message });
    }
  }

  function edit(id: string, fields: Partial<Campaign>) {
    setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...fields } : r)));
  }

  function commit(id: string, field: NumField) {
    const row = rows?.find((r) => r.id === id);
    if (!row || saved.current[id]?.[field] === row[field]) return;
    persist(id, { [field]: row[field] });
  }

  function setStatus(id: string, status: Campaign["status"]) {
    edit(id, { status });
    persist(id, { status });
  }

  async function remove(id: string) {
    setConfirmId(null);
    setRows((rs) => rs && rs.filter((r) => r.id !== id));
    setSave({ kind: "saving" });
    try {
      await api("DELETE", undefined, `?id=${encodeURIComponent(id)}`);
      setSave({ kind: "saved" });
    } catch (e) {
      setSave({ kind: "error", msg: (e as Error).message });
      load();
    }
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSave({ kind: "saving" });
    try {
      await api("POST", {
        name: String(f.get("name") ?? "").trim(),
        channel: String(f.get("channel") ?? "").trim() || "other",
        owner: String(f.get("owner") ?? "").trim() || "Unassigned",
        status: f.get("status"),
        budget_inr: Number(f.get("budget_inr")) || 0,
      });
      setSave({ kind: "saved" });
      setAdding(false);
      load();
    } catch (err) {
      setSave({ kind: "error", msg: (err as Error).message });
    }
  }

  const totals = rows ? liveTotals(rows) : null;
  const totalTone: Tone = !totals ? "neutral" : totals.blendedCac <= BASE_CAC ? "good" : totals.blendedCac <= HIST_CAC ? "warn" : "bad";

  const numInput = (c: Campaign, key: NumField, label: string) => (
    <input
      id={`${c.id}-${key}`}
      aria-label={`${label} for ${c.name}`}
      type="number"
      inputMode="numeric"
      min={0}
      value={c[key]}
      onChange={(e) => edit(c.id, { [key]: e.target.value === "" ? 0 : Number(e.target.value) })}
      onBlur={() => commit(c.id, key)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="cell"
    />
  );

  const deleteControl = (c: Campaign) =>
    confirmId === c.id ? (
      <span className="inline-flex items-center gap-1.5">
        <button type="button" onClick={() => remove(c.id)} className="btn btn-danger btn-sm">
          Delete
        </button>
        <button type="button" onClick={() => setConfirmId(null)} className="btn btn-quiet btn-sm">
          Keep
        </button>
      </span>
    ) : (
      <button
        type="button"
        onClick={() => setConfirmId(c.id)}
        aria-label={`Delete ${c.name}`}
        className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-bad"
      >
        <IconTrash size={17} />
      </button>
    );

  const costCell = (c: Campaign) => {
    if (!c.attendees) return <span className="text-muted">—</span>;
    const v = cac(c);
    const h = cacHealth(v);
    return (
      <span className="inline-flex items-center gap-2">
        <span className="num font-semibold">{inr(v)}</span>
        <StatusChip tone={h}>{HEALTH[h]}</StatusChip>
      </span>
    );
  };

  return (
    <div>
      <PageHead
        eyebrow="Execution"
        title="Campaigns"
        actions={
          <>
            <ResetDemoButton onDone={load} />
            <button type="button" onClick={() => setAdding((v) => !v)} className="btn btn-primary" aria-expanded={adding}>
              <IconPlus size={17} />
              New campaign
            </button>
          </>
        }
      >
        Edit spend, attendees or status and the Overview recomputes from these rows. Changes save when you leave a field.
      </PageHead>

      {/* live totals */}
      {totals && (
        <div className="panel mb-6 flex flex-wrap items-center gap-x-10 gap-y-4 px-5 py-4">
          <div>
            <div className="eyebrow">Attendees</div>
            <div className="h-display num mt-1 text-[30px]">{fmt(totals.attendees)}</div>
          </div>
          <div>
            <div className="eyebrow">Spend</div>
            <div className="h-display num mt-1 text-[30px]">{lakh(totals.spend)}</div>
          </div>
          <div>
            <div className="eyebrow">Blended cost / attendee</div>
            <div className="mt-1 flex items-center gap-2.5">
              <span className="h-display num text-[30px]">{inr(totals.blendedCac)}</span>
              <StatusChip tone={totalTone}>target {inr(BASE_CAC)}</StatusChip>
            </div>
          </div>
          <div className="ml-auto text-[13px]" aria-live="polite">
            {save.kind === "saving" && <span className="text-muted">Saving…</span>}
            {save.kind === "saved" && <span className="text-muted">All changes saved</span>}
            {save.kind === "error" && <span className="font-semibold text-bad">Couldn&apos;t save: {save.msg}</span>}
          </div>
        </div>
      )}

      {adding && (
        <form onSubmit={add} className="panel mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[2fr_1.2fr_1.2fr_1fr_1fr_auto] lg:items-end">
          <div>
            <label htmlFor="new-name" className="label">
              Campaign name
            </label>
            <input id="new-name" name="name" required placeholder="e.g. Hostel notice boards" className="field" />
          </div>
          <div>
            <label htmlFor="new-channel" className="label">
              Channel
            </label>
            <input id="new-channel" name="channel" placeholder="e.g. offline" className="field" />
          </div>
          <div>
            <label htmlFor="new-owner" className="label">
              Owner
            </label>
            <input id="new-owner" name="owner" placeholder="Unassigned" className="field" />
          </div>
          <div>
            <label htmlFor="new-status" className="label">
              Status
            </label>
            <select id="new-status" name="status" defaultValue="planned" className="field capitalize">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-budget" className="label">
              Budget ₹
            </label>
            <input id="new-budget" name="budget_inr" type="number" min={0} inputMode="numeric" placeholder="0" className="field num" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary">
              Add campaign
            </button>
            <button type="button" onClick={() => setAdding(false)} className="btn btn-quiet">
              Cancel
            </button>
          </div>
        </form>
      )}

      {loadErr && (
        <Notice title="Couldn't load campaigns">
          {loadErr}. Check the Supabase environment variables and that seed.sql has run.
        </Notice>
      )}
      {!rows && !loadErr && <div className="panel p-6 text-[14px] text-muted">Loading campaigns…</div>}

      {rows && rows.length === 0 && (
        <div className="panel p-8 text-center text-[14px] text-muted">No campaigns yet. Add the first one with New campaign.</div>
      )}

      {rows && rows.length > 0 && (
        <>
          {/* desktop / tablet table */}
          <div className="panel hidden overflow-x-auto md:block">
            <table className="w-full min-w-[920px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="px-4 py-3 font-normal">
                    <span className="eyebrow">Campaign</span>
                  </th>
                  <th className="px-3 py-3 font-normal">
                    <span className="eyebrow">Status</span>
                  </th>
                  {NUM_FIELDS.map((f) => (
                    <th key={f.key} className="px-3 py-3 text-right font-normal">
                      <span className="eyebrow">{f.label}</span>
                    </th>
                  ))}
                  <th className="px-3 py-3 font-normal">
                    <span className="eyebrow">Cost / attendee</span>
                  </th>
                  <th className="w-px px-3 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id} className="align-middle">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-[12.5px] text-muted">
                        <span className="font-mono">{c.id}</span> · {c.channel} · {c.owner}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`Status for ${c.name}`}
                        value={c.status}
                        onChange={(e) => setStatus(c.id, e.target.value as Campaign["status"])}
                        className="field w-[108px] py-1.5 text-[13px] capitalize"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    {NUM_FIELDS.map((f) => (
                      <td key={f.key} className="w-[118px] px-2 py-2.5">
                        {numInput(c, f.key, f.label)}
                      </td>
                    ))}
                    <td className="px-3 py-2.5">{costCell(c)}</td>
                    <td className="px-3 py-2.5 text-right">{deleteControl(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* phone cards */}
          <ul className="space-y-3 md:hidden">
            {rows.map((c) => (
              <li key={c.id} className="panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-[12.5px] text-muted">
                      <span className="font-mono">{c.id}</span> · {c.owner}
                    </div>
                  </div>
                  {deleteControl(c)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <select
                    aria-label={`Status for ${c.name}`}
                    value={c.status}
                    onChange={(e) => setStatus(c.id, e.target.value as Campaign["status"])}
                    className="field w-auto py-1.5 text-[13px] capitalize"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {costCell(c)}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-3">
                  {NUM_FIELDS.map((f) => (
                    <label key={f.key} htmlFor={`${c.id}-${f.key}-m`} className="block">
                      <span className="eyebrow">{f.label}</span>
                      <input
                        id={`${c.id}-${f.key}-m`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={c[f.key]}
                        onChange={(e) => edit(c.id, { [f.key]: e.target.value === "" ? 0 : Number(e.target.value) })}
                        onBlur={() => commit(c.id, f.key)}
                        className="field num mt-1 py-1.5 text-right"
                      />
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
