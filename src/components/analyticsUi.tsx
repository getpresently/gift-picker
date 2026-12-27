import { Fragment, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ClaySurface } from "./clay/ClaySurface";
import { change, fmt, NA } from "../data/insights";

/** Colors, labels, and small pieces shared by the Analytics tab's overview and its detail cards. */

export const INK = "#231410";
export const INK_2 = "rgba(35,20,16,0.62)";
export const INK_3 = "rgba(35,20,16,0.42)";
export const GRID = "rgba(35,20,16,0.08)";
export const CORAL = "#E64B45"; // sequential and series 1 (Amazon)
export const PLUM = "#7E3F71"; // series 2 (brand stores) and change markers; validated pair, light surface
export const SANS = "Geist, sans-serif";

export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : NA);
export const dayLabel = (d: string) => new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const sourceLabel = (s: string) => (s === "(direct)" ? "Direct" : s);
export const FILLS_IN = "Fills in from the day this was turned on.";
export const needsDim = (dim: string) => `Needs the ${dim} custom dimension (see the note above).`;

/* ---------------- shared pieces ---------------- */

export function Card({ title, sub, children, table }: { title: string; sub?: string; children: ReactNode; table?: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <ClaySurface tint="cream" style={{ padding: 22, marginBottom: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline", marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 16, color: INK }}>{title}</div>
          {sub && <div style={{ fontFamily: SANS, fontSize: 13, color: INK_2, marginTop: 3, lineHeight: 1.45 }}>{sub}</div>}
        </div>
        {table && (
          <button type="button" onClick={() => setShowTable((v) => !v)} style={linkButton}>
            {showTable ? "Show chart" : "Show table"}
          </button>
        )}
      </div>
      {showTable && table ? table : children}
    </ClaySurface>
  );
}

export const linkButton: CSSProperties = {
  background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: SANS, fontSize: 13,
  color: INK_2, textDecoration: "underline", textUnderlineOffset: 3, whiteSpace: "nowrap",
};

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: SANS, fontSize: 13, color: INK }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={`${h}-${i}`} style={{ textAlign: i ? "right" : "left", fontWeight: 600, color: INK_2, padding: "6px 4px", borderBottom: `1px solid ${GRID}` }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, ci) => (
              <td key={ci} style={{ textAlign: ci ? "right" : "left", padding: "6px 4px", borderBottom: `1px solid ${GRID}`, fontVariantNumeric: ci ? "tabular-nums" : undefined }}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Hover or focus tooltip. `lines` turns it into a wrapping box (one line each);
 * `align` keeps a wide box inside the card near the chart's edges.
 */
export function Tip({ text, lines, align = "center", children, style }: {
  text: string; lines?: string[]; align?: "left" | "center" | "right"; children: ReactNode; style?: CSSProperties;
}) {
  const [show, setShow] = useState(false);
  const place: CSSProperties = align === "left" ? { left: 0 } : align === "right" ? { right: 0 } : { left: "50%", transform: "translateX(-50%)" };
  return (
    <span
      tabIndex={0}
      aria-label={lines ? lines.join(". ") : text}
      onPointerEnter={() => setShow(true)}
      onPointerLeave={() => setShow(false)}
      onFocus={() => setShow(true)}
      onBlur={() => setShow(false)}
      style={{ position: "relative", display: "block", outline: "none", ...style }}
    >
      {children}
      {show && (
        <span style={{
          position: "absolute", bottom: "calc(100% + 6px)", zIndex: 5, ...place,
          background: INK, color: "#FFF8EE", fontFamily: SANS, fontSize: 12, padding: "6px 9px", borderRadius: 8,
          pointerEvents: "none", lineHeight: 1.45,
          ...(lines ? { whiteSpace: "normal", width: 250 } : { whiteSpace: "nowrap" }),
        }}>
          {lines ? (
            <>
              <span style={{ display: "block", fontWeight: 600 }}>{text}</span>
              {lines.map((l) => <span key={l} style={{ display: "block" }}>{l}</span>)}
            </>
          ) : text}
        </span>
      )}
    </span>
  );
}

export function Empty({ text }: { text: string }) {
  return <div style={{ fontFamily: SANS, fontSize: 13, color: INK_2, padding: "8px 0" }}>{text}</div>;
}

/* ---------------- stat tiles ---------------- */

export function changeText(c: ReturnType<typeof change>, days: number): string | null {
  if (!c) return null;
  const vs = `vs previous ${days} days`;
  if (c.kind === "new") return `New, none in the previous ${days} days`;
  if (c.kind === "flat") return `No change ${vs}`;
  return `${c.kind === "up" ? "↑" : "↓"} ${Math.abs(c.pct)}% ${vs}`;
}

export function Stat({ label, value, note, delta }: { label: string; value: string; note?: string; delta?: string | null }) {
  return (
    <ClaySurface tint="cream" style={{ padding: "16px 18px" }}>
      <div style={{ fontFamily: SANS, fontSize: 13, color: INK_2 }}>{label}</div>
      <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 30, color: INK, marginTop: 4, letterSpacing: "-0.01em" }}>{value}</div>
      {delta && <div style={{ fontFamily: SANS, fontSize: 12, color: INK, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{delta}</div>}
      {note && <div style={{ fontFamily: SANS, fontSize: 12, color: INK_3, marginTop: 4 }}>{note}</div>}
    </ClaySurface>
  );
}

/* ---------------- charts ---------------- */

/**
 * Horizontal bars, one hue, value at the tip. All rows share one grid, so every
 * bar is measured against the same track and lengths stay comparable on phones.
 */
export function HBars({ items, sub }: { items: { label: string; value: number; tip: string }[]; sub?: (v: number, i: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(80px, min(170px, 36%)) minmax(0, 1fr) auto", columnGap: 12, rowGap: 10, alignItems: "center" }}>
      {items.map((it, i) => (
        <Fragment key={it.label}>
          <div style={{ fontFamily: SANS, fontSize: 13, color: INK, overflowWrap: "anywhere" }}>{it.label}</div>
          <Tip text={it.tip}>
            <div style={{ width: `${Math.max(1.5, (it.value / max) * 100)}%`, height: 20, background: CORAL, borderRadius: "0 4px 4px 0" }} />
          </Tip>
          <span style={{ fontFamily: SANS, fontSize: 13, color: INK, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            {fmt(it.value)}
            {sub && <span style={{ color: INK_3 }}> {sub(it.value, i)}</span>}
          </span>
        </Fragment>
      ))}
    </div>
  );
}
