import type { ReactNode } from "react";
import { ClaySurface } from "./clay/ClaySurface";
import { useIsMobile } from "../hooks/useIsMobile";
import {
  change, fmt, fmtRate, fmtShare, headline, nextSteps, per100, placeTotal, type ClickedGift, type Overview, type Week,
} from "../data/insights";
import { partnerGroups } from "../data/partners";
import { Card, changeText, CORAL, dayLabel, Empty, GRID, INK, INK_2, INK_3, needsDim, SANS, Stat, Tip } from "./analyticsUi";

/**
 * The top of the Analytics tab: how many people shopped, whether they clicked,
 * whether those clicks can earn, and what to work on next. The math and the
 * wording of the steps live in src/data/insights.ts.
 */

const CHANNEL_LABELS: Record<string, string> = {
  "Organic Search": "Search engines", Direct: "Direct or unknown", "AI Assistant": "AI assistants (ChatGPT, Gemini)", Referral: "Links on other sites",
  "Organic Social": "Social", Unassigned: "Not sorted by Google", Email: "Email",
};
const CLICKED_ROWS = 12;
const POST_ROWS = 10;

const linkStyle = { color: INK, textDecoration: "underline", textUnderlineOffset: 3, textDecorationColor: INK_3 } as const;
const cell = { padding: "8px 4px", borderBottom: `1px solid ${GRID}` } as const;

/** Name on the left, numbers on the right; the first column wraps and the rest never do. */
function Table({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: SANS, fontSize: 14, color: INK, lineHeight: 1.4 }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" style={{ ...cell, textAlign: i ? "right" : "left", fontWeight: 600, fontSize: 12.5, color: INK_2, verticalAlign: "bottom" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            {r.cells.map((c, i) => (
              <td key={i} style={{ ...cell, textAlign: i ? "right" : "left", verticalAlign: "top", ...(i ? { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } : { overflowWrap: "anywhere" }) }}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const weekLabel = (w: Week) => `${dayLabel(w.start)} to ${dayLabel(w.end)}`;

/** One measure by week, value on every column. */
function WeekColumns({ title, weeks, value }: { title: string; weeks: Week[]; value: (w: Week) => number }) {
  const max = Math.max(1, ...weeks.map(value));
  const H = 96;
  return (
    <div>
      <div style={{ fontFamily: SANS, fontSize: 13.5, color: INK, marginBottom: 10 }}>{title}</div>
      <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${GRID}` }}>
        {weeks.map((w) => (
          <Tip key={w.start} text={`${weekLabel(w)}: ${fmt(value(w))}`} style={{ flex: 1, minWidth: 0 }}>
            <div style={{ height: H + 20, display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
              <span style={{ fontFamily: SANS, fontSize: 12, color: INK_2, fontVariantNumeric: "tabular-nums", marginBottom: 3 }}>{fmt(value(w))}</span>
              <div style={{ width: "100%", maxWidth: 34, height: Math.max(value(w) ? 2 : 0, (value(w) / max) * H), background: CORAL, borderRadius: "4px 4px 0 0" }} />
            </div>
          </Tip>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: SANS, fontSize: 11.5, color: INK_2, marginTop: 5 }}>
        <span>Week of {dayLabel(weeks[0].start)}</span>
        <span>Week of {dayLabel(weeks[weeks.length - 1].start)}</span>
      </div>
    </div>
  );
}

const amazonLink = (g: ClickedGift) => (g.hasAmazon == null ? "No longer live" : g.hasAmazon ? "Yes" : "No");

export function AnalyticsOverview({ o, days }: { o: Overview; days: number }) {
  const isMobile = useIsMobile();
  const steps = nextSteps(o, days);
  const cur = o.places.current;
  const prev = o.places.previous;
  const all = placeTotal(cur);
  const allBefore = placeTotal(prev);
  const rate = per100(cur.results, o.people.current);
  const rateBefore = per100(prev.results, o.people.previous);
  const delta = (a: number | null, b: number | null) => changeText(change(a, b), days);
  const rateOf = (clicks: number, visits: number) => fmtRate(per100(clicks, visits));

  return (
    <>
      <p style={{ fontFamily: SANS, fontSize: isMobile ? 18 : 21, fontWeight: 500, lineHeight: 1.4, letterSpacing: "-0.01em", color: INK, margin: "4px 0 20px", maxWidth: 760, textWrap: "pretty" }}>
        {headline(o, days)}
      </p>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))", gap: 14, marginBottom: 18 }}>
        <Stat label="People who saw results" value={fmt(o.people.current)} delta={delta(o.people.current, o.people.previous)} />
        <Stat label="Store clicks per 100 of them" value={fmtRate(rate)} delta={delta(rate, rateBefore)} note={`${fmt(cur.results)} clicks from results`} />
        {o.amazon && (
          <>
            <Stat label="Clicks that can earn" value={fmt(o.amazon.current)} delta={delta(o.amazon.current, o.amazon.previous)}
              note={`Amazon, ${fmtShare(all ? o.amazon.current / all : null)} of ${fmt(all)} store clicks`} />
            <Stat label="Clicks that can't earn" value={fmt(Math.max(0, all - o.amazon.current))} delta={delta(all - o.amazon.current, allBefore - o.amazon.previous)}
              note="To brands' own stores" />
          </>
        )}
      </div>

      <ClaySurface tint="cream" style={{ padding: isMobile ? 18 : 22, marginBottom: 18 }}>
        <h2 style={{ fontFamily: SANS, fontWeight: 600, fontSize: 18, color: INK, margin: "0 0 4px" }}>Do this next</h2>
        {steps.length ? (
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {steps.map((s, i) => (
              <li key={s.key} style={{ display: "grid", gridTemplateColumns: "22px minmax(0, 1fr)", columnGap: 8, padding: "14px 0", borderTop: i ? `1px solid ${GRID}` : undefined, fontFamily: SANS, color: INK }}>
                <span style={{ fontSize: 15, color: INK_2, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{s.title}</div>
                  <div style={{ fontSize: 14, color: INK_2, lineHeight: 1.5, marginTop: 4, maxWidth: 760 }}>
                    {s.why}
                    {s.href && <> <a href={s.href} target="_blank" rel="noopener" style={{ ...linkStyle, whiteSpace: "nowrap" }}>{s.link}</a></>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        ) : <Empty text="Nothing stands out in this period. Try a longer one." />}
      </ClaySurface>

      {o.weeks.length > 1 && (
        <Card title="Week by week" sub="The last full weeks, ending yesterday, whichever period is picked above">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 28 }}>
            <WeekColumns title="People who saw results" weeks={o.weeks} value={(w) => w.people} />
            <WeekColumns title="Store clicks from results" weeks={o.weeks} value={(w) => w.resultsClicks} />
            <WeekColumns title="Store clicks from gift pages and posts" weeks={o.weeks} value={(w) => w.otherClicks} />
          </div>
        </Card>
      )}

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", columnGap: 18, alignItems: "start" }}>
        <Card title="Where visits start" sub="Store clicks anywhere on the site, credited to the page the visit began on">
          {o.landings.length ? (
            <Table head={["First page", "Visits", "Store clicks", "Per 100 visits"]} rows={o.landings.map((l) => ({
              key: l.key,
              cells: [l.href ? <a href={l.href} target="_blank" rel="noopener" style={linkStyle}>{l.label}</a> : l.label, fmt(l.visits), fmt(l.clicks), rateOf(l.clicks, l.visits)],
            }))} />
          ) : <Empty text="No visits in this period." />}
        </Card>
        <Card title="How people find the site" sub="Visits by where they came from, and the store clicks they made">
          {o.channels.length ? (
            <Table head={["Came from", "Visits", "Store clicks", "Per 100 visits"]} rows={o.channels.map((c) => ({
              key: c.channel, cells: [CHANNEL_LABELS[c.channel] ?? c.channel, fmt(c.visits), fmt(c.clicks), rateOf(c.clicks, c.visits)],
            }))} />
          ) : <Empty text="No visits in this period." />}
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", columnGap: 18, alignItems: "start" }}>
        <Card title="Gifts people click" sub="A gift with no Amazon link can't earn a commission">
          {!o.clicked ? <Empty text={needsDim("gift_name")} /> : o.clicked.length ? (
            <Table head={["Gift", "Store clicks", "Amazon link?"]} rows={o.clicked.slice(0, CLICKED_ROWS).map((g) => ({
              key: g.name, cells: [g.id ? <a href={`/gift/${g.id}`} target="_blank" rel="noopener" style={linkStyle}>{g.name}</a> : g.name, fmt(g.clicks), amazonLink(g)],
            }))} />
          ) : <Empty text="No store clicks in this period." />}
        </Card>
        <Card title="Blog posts" sub="Visits that began on a post, and the store clicks made in them">
          {o.posts.length ? (
            <Table head={["Post", "Visits", "Store clicks"]} rows={o.posts.slice(0, POST_ROWS).map((p) => ({
              key: p.slug, cells: [<a href={`/blog/${p.slug}`} target="_blank" rel="noopener" style={linkStyle}>{p.title}</a>, fmt(p.visits), fmt(p.clicks)],
            }))} />
          ) : <Empty text="No visits began on a post in this period." />}
        </Card>
      </div>

      <Card title="Clicks to brands' own stores" sub="Grouped by partner program, so you can see what each one could pay for. Amazon clicks aren't counted here.">
        {!o.brandClicks ? <Empty text={needsDim("gift_name and destination")} /> : o.brandClicks.stores.length ? (
          <>
            {partnerGroups(o.brandClicks).map((g, i) => (
              <section key={g.key} style={{ marginTop: i ? 24 : 0 }}>
                <h3 style={{ fontFamily: SANS, fontWeight: 600, fontSize: 15, color: INK, margin: "0 0 4px" }}>
                  {g.title}: {fmt(g.clicks)} {g.clicks === 1 ? "click" : "clicks"}
                </h3>
                <Table head={["Store", "Store clicks"]} rows={g.rows.map((r) => ({
                  key: r.key,
                  cells: [
                    <>
                      {r.name}{r.note && <span style={{ color: INK_2 }}> · {r.note}</span>}
                      <span style={{ display: "block", fontSize: 12.5, color: INK_2 }}>
                        {r.gifts.map((x, j) => <span key={x.id}>{j > 0 && ", "}<a href={`/gift/${x.id}`} target="_blank" rel="noopener" style={{ ...linkStyle, color: INK_2 }}>{x.name}</a></span>)}
                      </span>
                    </>,
                    fmt(r.clicks),
                  ],
                }))} />
              </section>
            ))}
            {o.brandClicks.unknown > 0 && (
              <div style={{ fontFamily: SANS, fontSize: 12.5, color: INK_2, marginTop: 14 }}>
                Another {fmt(o.brandClicks.unknown)} came from gifts that have since left the site, been renamed, or weren't recorded.
              </div>
            )}
          </>
        ) : <Empty text="No clicks to brands' own stores in this period." />}
      </Card>
    </>
  );
}
