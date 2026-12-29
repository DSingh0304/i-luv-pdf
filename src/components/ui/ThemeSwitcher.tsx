"use client";

import { useEffect, useState } from "react";
import { Palette } from "lucide-react";

export type AppThemeId = "atelier" | "matcha" | "slate" | "nordic";

const THEMES: { id: AppThemeId; label: string; swatch: string }[] = [
  { id: "atelier", label: "Atelier Paper", swatch: "#f6f5f1" },
  { id: "matcha", label: "Matcha Studio", swatch: "#166534" },
  { id: "slate", label: "Midnight Slate", swatch: "#191816" },
  { id: "nordic", label: "Nordic Dusk", swatch: "#38bdf8" },
];

const THEME_STORAGE_KEY = "iluvpdf-theme-id";

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<AppThemeId>("matcha");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as AppThemeId | null;
    if (saved && THEMES.some((t) => t.id === saved)) {
      setTheme(saved);
      document.documentElement.setAttribute("data-theme", saved);
    } else {
      setTheme("matcha");
      document.documentElement.setAttribute("data-theme", "matcha");
    }
  }, []);

  const selectTheme = (id: AppThemeId) => {
    setTheme(id);
    localStorage.setItem(THEME_STORAGE_KEY, id);
    document.documentElement.setAttribute("data-theme", id);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Switch color theme"
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors hover:opacity-85"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
        }}
      >
        <Palette className="h-3.5 w-3.5" style={{ color: "var(--brand-dot)" }} />
        <span className="hidden md:inline">
          {THEMES.find((t) => t.id === theme)?.label}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-44 rounded-xl border p-1.5 shadow-lg"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {THEMES.map((t) => {
            const active = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => selectTheme(t.id)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  backgroundColor: active ? "var(--bg-subtle)" : "transparent",
                  color: "var(--text-primary)",
                }}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full border"
                    style={{
                      backgroundColor: t.swatch,
                      borderColor: "var(--border-strong)",
                    }}
                  />
                  <span>{t.label}</span>
                </span>
                {active && (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: "var(--brand-dot)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
