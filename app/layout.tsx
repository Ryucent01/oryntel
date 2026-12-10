import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { PwaRegistration } from "@/components/pwa-registration";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Oryntel", template: "%s | Oryntel" },
  description: "Guest services and hotel operations in one workspace.",
  appleWebApp: { capable: true, title: "Oryntel" },
  icons: { icon: "/icons/oryntel-192.png", apple: "/icons/oryntel-192.png" },
};

export const viewport: Viewport = { themeColor: "#185d50" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <a href="#content" className="sr-only focus:not-sr-only">Skip to content</a>
        <header className="border-b border-border bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <Link href="/" className="flex items-center gap-3 font-bold tracking-tight">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-primary text-lg text-white">O</span>
              <span className="text-xl">Oryntel</span>
            </Link>
            <span className="text-sm font-medium text-muted-foreground">Foundation preview</span>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">{children}</main>
        <PwaRegistration />
      </body>
    </html>
  );
}
