"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CommandPalette } from "./CommandPalette";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";
import { ThemeProvider } from "./ThemeProvider";
import { ConsentBanner } from "../monetization/ConsentBanner";

export function AppShell({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <ThemeProvider>
      <div className="flex min-h-screen flex-col">
        <Navbar onOpenPalette={() => setPaletteOpen(true)} />
        <main className="flex-1">{children}</main>
        <Footer />
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ConsentBanner />
    </ThemeProvider>
  );
}
