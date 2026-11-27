"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconAnalyst, IconCampaigns, IconMoon, IconOverview, IconSun, IconTasks, TicketMark } from "./icons";

const TABS = [
  { href: "/", label: "Overview", Icon: IconOverview },
  { href: "/campaigns", label: "Campaigns", Icon: IconCampaigns },
  { href: "/tasks", label: "Tasks", Icon: IconTasks },
  { href: "/analyst", label: "Analyst", Icon: IconAnalyst },
];

const THEME_EVENT = "gc-theme-change";

function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    const read = () => {
      const attr = document.documentElement.getAttribute("data-theme");
      setDark(attr ? attr === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
    };
    read();
    window.addEventListener(THEME_EVENT, read);
    return () => window.removeEventListener(THEME_EVENT, read);
  }, []);

  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("gc-theme", next);
    } catch {
      /* storage blocked: the choice lasts for this visit only */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="grid h-9 w-9 flex-none place-items-center rounded-lg border border-line text-muted transition-colors hover:text-ink"
    >
      {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <TicketMark />
      <span className="leading-none">
        <span className="h-display block text-[22px]">CampusFest</span>
        <span className="eyebrow mt-1 block text-[10px]">Growth Center</span>
      </span>
    </Link>
  );
}

export function Nav() {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <>
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-5 py-7 lg:flex">
        <Brand />
        <nav aria-label="Main" className="mt-10 flex flex-col gap-1">
          {TABS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-semibold transition-colors ${
                  active ? "bg-accent/10 text-accent" : "text-muted hover:bg-sunken hover:text-ink"
                }`}
              >
                <Icon size={19} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4">
          <dl className="space-y-2.5 border-t border-line pt-5 text-[13px]">
            {[
              ["Edition", "CampusFest 2026"],
              ["City", "Mumbai"],
              ["Track", "Attendee growth"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="eyebrow">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-muted">Theme</span>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* phone header */}
      <header
        className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md lg:hidden"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="gutter flex h-14 items-center justify-between">
          <Brand />
          <ThemeToggle />
        </div>
      </header>

      {/* phone tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="gutter grid h-16 grid-cols-4">
          {TABS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                <Icon size={21} />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
