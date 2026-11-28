"use client";
import { useRef, useState } from "react";
import { IconReset } from "./icons";
import { ToneGlyph } from "./ui";
import { SEED_CAMPAIGNS, SEED_TASKS } from "@/lib/seed-data";

/**
 * "Reset to original data" — puts campaigns, tasks and targets back to the
 * starting data (the 2026 plan snapshot in src/lib/seed-data.ts) after a
 * confirmation that explains, in plain words, what will happen. Calls onDone()
 * so the page can reload.
 */
export function ResetDemoButton({ onDone }: { onDone?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  function open() {
    setResult(null);
    dialog.current?.showModal();
  }

  async function reset() {
    setBusy(true);
    try {
      const r = await fetch("/api/reset", { method: "POST", cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Reset failed (${r.status})`);
      dialog.current?.close();
      setResult({ ok: true, msg: "Done. The app now shows the original starting data again." });
      onDone?.();
    } catch (e) {
      setResult({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={open} className="btn btn-quiet">
        <IconReset size={17} />
        Reset to original data
      </button>

      {result?.ok && (
        <span role="status" className="inline-flex items-center gap-1.5 text-[13px] text-muted">
          <ToneGlyph tone="good" />
          {result.msg}
        </span>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="reset-title"
        className="panel w-[min(92vw,520px)] p-0 text-ink shadow-xl backdrop:bg-black/45"
        onClose={() => setBusy(false)}
      >
        <div className="p-6">
          <h2 id="reset-title" className="h-display text-[28px]">
            Reset to the original data?
          </h2>
          <p className="mt-3 text-[14.5px] leading-relaxed">
            This puts the app back to how it started. You will see the <b>original starting data</b> again, exactly as it was first
            loaded: the 2026 plan built from the CampusFest 2025 dataset.
          </p>

          <div className="mt-4 text-[14px] leading-relaxed">
            <div className="font-semibold">What will happen</div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
              <li>All {SEED_CAMPAIGNS.length} campaigns go back to their original numbers (budgets, spend, registrations, targets and status).</li>
              <li>Any campaign that was added is deleted.</li>
              <li>The task list goes back to the {SEED_TASKS.length} starting tasks. Any task that was added is deleted.</li>
              <li>The base and stretch targets go back to the original plan.</li>
              <li>The Overview, the scale / change / stop badges and the AI analyst will then show the original numbers.</li>
            </ul>
          </div>

          <div className="mt-4 rounded-lg border border-line bg-sunken p-3 text-[13.5px] leading-relaxed">
            <span className="font-semibold">Please note:</span> every change made since the start, by you or anyone else using
            this link, will be lost. This cannot be undone. The original CampusFest 2025 dataset itself is never changed, so nothing
            from it is lost.
          </div>

          {result && !result.ok && (
            <p role="alert" className="mt-3 flex items-start gap-1.5 text-[13.5px]">
              <span className="mt-1">
                <ToneGlyph tone="bad" />
              </span>
              {result.msg}
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()} disabled={busy} autoFocus>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={reset} disabled={busy}>
              {busy ? "Resetting…" : "Yes, reset to original data"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
