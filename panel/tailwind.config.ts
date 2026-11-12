import type { Config } from "tailwindcss";

/**
 * El panel usa Tailwind CSS v4 (PostCSS + `@theme` en globals.css).
 * Este archivo documenta el mapeo de tokens y sirve de referencia;
 * las utilidades reales se generan desde `src/app/globals.css` → `@theme inline`.
 *
 * Tokens → clases:
 *   --canvas          → bg-canvas / text-canvas
 *   --surface         → bg-surface
 *   --surface-sunk    → bg-surface-sunk
 *   --surface-hover   → bg-surface-hover / hover:bg-surface-hover
 *   --ink             → text-ink
 *   --ink-muted       → text-ink-muted
 *   --ink-faint       → text-ink-faint
 *   --line            → border-line
 *   --line-strong     → border-line-strong
 *   --accent          → bg-accent / text-accent
 *   --accent-hover    → bg-accent-hover
 *   --accent-tint     → bg-accent-tint
 *   --accent-text     → text-accent-text
 *   --ok / --ok-tint  → text-ok / bg-ok-tint
 *   --warn / --warn-tint
 *   --danger / --danger-tint
 *   --neutral-tint
 *   --shadow-float    → shadow-float
 *   --radius (4px)    → rounded
 *   --radius-lg (8px) → rounded-lg
 */
const config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: {
          DEFAULT: "var(--surface)",
          sunk: "var(--surface-sunk)",
          hover: "var(--surface-hover)",
        },
        ink: {
          DEFAULT: "var(--ink)",
          muted: "var(--ink-muted)",
          faint: "var(--ink-faint)",
        },
        line: {
          DEFAULT: "var(--line)",
          strong: "var(--line-strong)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          tint: "var(--accent-tint)",
          text: "var(--accent-text)",
        },
        ok: {
          DEFAULT: "var(--ok)",
          tint: "var(--ok-tint)",
        },
        warn: {
          DEFAULT: "var(--warn)",
          tint: "var(--warn-tint)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          tint: "var(--danger-tint)",
        },
        "neutral-tint": "var(--neutral-tint)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
      fontSize: {
        page: ["22px", { lineHeight: "28px", fontWeight: "600" }],
        section: ["18px", { lineHeight: "26px", fontWeight: "600" }],
        subsection: ["15px", { lineHeight: "22px", fontWeight: "500" }],
        body: ["14px", { lineHeight: "21px", fontWeight: "400" }],
        ui: ["13px", { lineHeight: "18px", fontWeight: "400" }],
        meta: ["12px", { lineHeight: "16px", fontWeight: "400" }],
      },
      spacing: {
        sidebar: "var(--sidebar-width)",
        "sidebar-collapsed": "var(--sidebar-collapsed)",
        topbar: "var(--topbar-height)",
        detail: "var(--detail-panel-width)",
        control: "var(--control-height)",
        row: "var(--row-height)",
      },
      borderRadius: {
        DEFAULT: "4px",
        lg: "8px",
        none: "0",
      },
      boxShadow: {
        float: "var(--sf-float)",
      },
      transitionDuration: {
        DEFAULT: "120ms",
      },
      transitionProperty: {
        motion: "opacity, transform",
      },
    },
  },
  plugins: [],
} satisfies Config;

export default config;
