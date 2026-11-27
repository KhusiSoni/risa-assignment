import type { ReactNode } from "react";

export type Tone = "good" | "warn" | "bad" | "info" | "neutral";

const TONE_VAR: Record<Tone, string> = {
  good: "--good",
  warn: "--warn",
  bad: "--bad",
  info: "--info",
  neutral: "--muted",
};

export const toneColor = (tone: Tone) => `rgb(var(${TONE_VAR[tone]}))`;

/** Status is never colour alone: each tone has its own shape. */
export function ToneGlyph({ tone, size = 9 }: { tone: Tone; size?: number }) {
  const fill = toneColor(tone);
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true" className="flex-none">
      {tone === "good" && <circle cx="5" cy="5" r="4.5" fill={fill} />}
      {tone === "warn" && <path d="M5 0.6 9.6 9.2H0.4Z" fill={fill} />}
      {tone === "bad" && <path d="M5 0.3 9.7 5 5 9.7 0.3 5Z" fill={fill} />}
      {tone === "info" && <rect x="0.8" y="0.8" width="8.4" height="8.4" rx="1.6" fill={fill} />}
      {tone === "neutral" && <circle cx="5" cy="5" r="3.6" fill="none" stroke={fill} strokeWidth="1.6" />}
    </svg>
  );
}

export function StatusChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-[3px] text-[11.5px] font-semibold leading-[1.2] text-ink">
      <ToneGlyph tone={tone} />
      {children}
    </span>
  );
}

export function SectionHead({ id, eyebrow, title, note }: { id?: string; eyebrow: string; title: string; note?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2 id={id} className="h-display mt-1 text-[26px]">
          {title}
        </h2>
      </div>
      {note && <div className="max-w-md text-[13px] text-muted">{note}</div>}
    </div>
  );
}

export function PageHead({ eyebrow, title, children, actions }: { eyebrow: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="h-display mt-1.5 text-[40px] lg:text-[48px]">{title}</h1>
        {children && <p className="mt-2 max-w-[62ch] text-[14.5px] text-muted">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Message area for load / save problems: says what failed and what to check. */
export function Notice({ tone = "bad", title, children }: { tone?: Tone; title: string; children?: ReactNode }) {
  return (
    <div role="status" className="panel flex gap-3 p-4">
      <span className="mt-1">
        <ToneGlyph tone={tone} size={11} />
      </span>
      <div className="min-w-0 text-[14px]">
        <div className="font-semibold">{title}</div>
        {children && <div className="mt-1 break-words text-muted">{children}</div>}
      </div>
    </div>
  );
}
