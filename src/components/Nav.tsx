"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const TABS = [
  { href: "/", label: "Dashboard" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "/tasks", label: "Tasks" },
  { href: "/analyst", label: "AI Analyst" },
];

export function Nav() {
  const path = usePathname();
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem("gc-theme");
    if (stored) {
      document.documentElement.classList.toggle("dark", stored === "dark");
      document.documentElement.classList.toggle("light", stored === "light");
      setDark(stored === "dark");
    } else {
      setDark(window.matchMedia("(prefers-color-scheme: dark)").matches);
    }
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.classList.toggle("light", !next);
    localStorage.setItem("gc-theme", next ? "dark" : "light");
  }

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-brand font-display text-base font-bold text-white">
            GC
          </span>
          <div>
            <div className="font-display text-base font-semibold leading-tight">CampusFest Growth Center</div>
            <div className="text-xs text-muted">Attendee Growth · Mumbai</div>
          </div>
        </div>
        <nav className="scroll-x -mx-1 flex flex-1 gap-1">
          {TABS.map((t) => {
            const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold ${
                  active ? "bg-brand/15 text-brand" : "text-muted hover:bg-subtle hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={toggle}
          aria-label="Toggle theme"
          className="rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-muted hover:text-ink"
        >
          {dark ? "☀" : "☾"}
        </button>
      </div>
    </header>
  );
}
