import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 20, children, ...rest }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconOverview = (p: P) => (
  <Base {...p}>
    <path d="M3 20h18" />
    <path d="M6.5 16.5v-5" />
    <path d="M12 16.5V6" />
    <path d="M17.5 16.5v-8" />
  </Base>
);

export const IconCampaigns = (p: P) => (
  <Base {...p}>
    <path d="M3.5 10v4a1 1 0 0 0 1 1H7l6 4V5L7 9H4.5a1 1 0 0 0-1 1z" />
    <path d="M17 9.2a4 4 0 0 1 0 5.6" />
    <path d="M19.6 6.8a7.5 7.5 0 0 1 0 10.4" />
  </Base>
);

export const IconTasks = (p: P) => (
  <Base {...p}>
    <path d="M10 6.5h10M10 12h10M10 17.5h10" />
    <path d="m3.8 6.5 1.4 1.4 2.4-2.6M3.8 12l1.4 1.4 2.4-2.6M3.8 17.5l1.4 1.4 2.4-2.6" />
  </Base>
);

export const IconAnalyst = (p: P) => (
  <Base {...p}>
    <path d="M11 3.5 12.9 9l5.6 1.9-5.6 1.9L11 18.4l-1.9-5.6-5.6-1.9L9.1 9z" />
    <path d="M18.5 15.5 19.3 17.7l2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
  </Base>
);

export const IconSun = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Base>
);

export const IconMoon = (p: P) => (
  <Base {...p}>
    <path d="M20 14.6A8.2 8.2 0 0 1 9.4 4 8.2 8.2 0 1 0 20 14.6z" />
  </Base>
);

export const IconPlus = (p: P) => (
  <Base {...p}>
    <path d="M12 5v14M5 12h14" />
  </Base>
);

export const IconTrash = (p: P) => (
  <Base {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Base>
);

export const IconReset = (p: P) => (
  <Base {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
    <path d="M4 4.5v4.2h4.2" />
  </Base>
);

export const IconSend = (p: P) => (
  <Base {...p}>
    <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
  </Base>
);

export const IconChevron = (p: P) => (
  <Base {...p}>
    <path d="m9 6 6 6-6 6" />
  </Base>
);

export const IconArrowRight = (p: P) => (
  <Base {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Base>
);

/** The brand mark: an admit ticket with side notches and a perforation. */
export function TicketMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 22) / 32} viewBox="0 0 32 22" aria-hidden="true">
      <path
        d="M3 0H29A3 3 0 0 1 32 3V8A3 3 0 0 0 32 14V19A3 3 0 0 1 29 22H3A3 3 0 0 1 0 19V14A3 3 0 0 0 0 8V3A3 3 0 0 1 3 0Z"
        fill="rgb(var(--accent))"
      />
      <path d="M22 3.5v15" stroke="rgb(var(--on-accent))" strokeWidth="1.4" strokeDasharray="2 2" />
    </svg>
  );
}
