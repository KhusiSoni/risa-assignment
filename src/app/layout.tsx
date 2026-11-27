import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/Nav";

// Next has no fallback metrics for Big Shoulders; the CSS stack (Arial Narrow, Impact) covers the swap.
const display = Big_Shoulders({ subsets: ["latin"], variable: "--font-display", display: "swap", adjustFontFallback: false });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "CampusFest Growth Center",
  description: "Attendee-growth command center for CampusFest 2026, Mumbai.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F4F7" },
    { media: "(prefers-color-scheme: dark)", color: "#141019" },
  ],
};

// Apply a saved theme before first paint so there is no light/dark flash.
const themeInit = `try{var t=localStorage.getItem("gc-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-[15px] text-ink antialiased">
        <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
          <Nav />
          <main className="gutter main-pad mx-auto w-full max-w-[1180px] pt-6 lg:pt-10">{children}</main>
        </div>
      </body>
    </html>
  );
}
