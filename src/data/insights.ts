/**
 * The pure numbers behind the Analytics tab in /review: KPI values and their
 * change against the previous period, the takeaway sentences, before/after
 * windows around site changes, per-gift opens and click rates, and what gets shared.
 *
 * No I/O here. The worker (workers-site/analytics.js) runs these on GA4 rows,
 * the dev mock in ReviewAnalytics.tsx runs them on sample rows, and
 * scripts/check-insights.mjs runs them on hand-made cases.
 */

import { CHANGES, type SiteChange } from "./changes";

/* ---------------- shapes ---------------- */

export type EventStat = { eventCount: number; totalUsers: number };

/** One period of site totals, event counts, and results-page numbers. */
export type PeriodData = {
  totals: { activeUsers?: number; sessions?: number };
  events: Record<string, EventStat | undefined>;
  /** `clicks` are store clicks made on results; clicks on gift pages and posts are not in it. */
  results: { views: number; seconds: number; users: number; clicks: number };
};

export type FunnelStep = { name: string; users: number };
export type Funnel = { closed: boolean; error?: string; steps: FunnelStep[] };

export type SourceRow = { sessionSource: string; sessions: number; engagedSessions: number; storeClicks: number };

/** One day of the 90-day series. `date` is GA's YYYYMMDD. */
export type DailyRow = {
  date: string;
  visitors: number;
  /** People who started the quiz (quiz_start or a quiz question view, whichever is larger). */
  quizStarters: number;
  /** People who finished the quiz. */
  quizFinishers: number;
  /** Finished quizzes (events). */
  quizzes: number;
  opens: number;
  storeClicks: number;
  resultsViews: number;
  /** People who saw results, and the store clicks made there (the rest of storeClicks came from gift pages and posts). */
  resultsUsers: number;
  resultsClicks: number;
};

export type WindowStats = {
  days: number;
  visitorsPerDay: number;
  startShare: number | null;
  finishShare: number | null;
  clicksPer100: number | null;
  opensPer100: number | null;
};

export type ChangeStatus = "future" | "waiting" | "partial" | "complete";

export type ChangeImpact = {
  /** YYYY-MM-DD, as written in changes.ts. */
  date: string;
  titles: string[];
  status: ChangeStatus;
  /** Complete days after the change day that are in the after window (0 to 7). */
  afterDays: number;
  before: WindowStats | null;
  after: WindowStats | null;
};

/** Per gift from GA events: opens (every gift_open), store clicks, link copies, and times its card was seen on results. */
export type GiftStat = { name: string; opens: number; clicks: number; copies: number; seen: number };

/* ---------------- formatting (shared by the worker's sentences and the page) ---------------- */

/** Shown where a value can't be computed (nothing to divide by). */
export const NA = "n/a";

export const fmt = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K` : Math.round(n).toLocaleString("en-US");

/** Rates such as "per 100 views": one decimal below 10, whole numbers above. */
export const fmtRate = (n: number | null) => {
  if (n == null || !isFinite(n)) return NA;
  if (n === 0) return "0";
  return n < 10 ? n.toFixed(1) : fmt(n);
};

export const fmtShare = (n: number | null) => (n == null || !isFinite(n) ? NA : `${Math.round(n * 100)}%`);

export const duration = (s: number | null) => {
  if (s == null || !isFinite(s) || s <= 0) return NA;
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return m ? `${m}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
};

export const per100 = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);
const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);

/* ---------------- KPIs and their change ---------------- */

export const KPI_KEYS = ["visitors", "quizzesFinished", "quizzesPerTaker", "resultsSeconds", "opensPer100", "clicksPer100"] as const;
export type KpiKey = (typeof KPI_KEYS)[number];
export type Kpis = Record<KpiKey, number | null>;

export const KPI_LABELS: Record<KpiKey, string> = {
  visitors: "Visitors",
  quizzesFinished: "Quizzes finished",
  quizzesPerTaker: "Quizzes per quiz taker",
  resultsSeconds: "Time on results",
  opensPer100: "Gifts opened per 100 results views",
  clicksPer100: "Store clicks per 100 results views",
};

export function fmtKpi(key: KpiKey, v: number | null): string {
  if (v == null) return NA;
  if (key === "resultsSeconds") return duration(v);
  if (key === "quizzesPerTaker") return v.toFixed(1);
  if (key === "opensPer100" || key === "clicksPer100") return fmtRate(v);
  return fmt(v);
}

const ev = (p: PeriodData, name: string): EventStat => p.events[name] ?? { eventCount: 0, totalUsers: 0 };

export function kpis(p: PeriodData): Kpis {
  const done = ev(p, "quiz_complete");
  return {
    visitors: p.totals.activeUsers ?? 0,
    quizzesFinished: done.eventCount,
    quizzesPerTaker: done.totalUsers > 0 ? done.eventCount / done.totalUsers : null,
    resultsSeconds: p.results.views > 0 ? p.results.seconds / p.results.views : null,
    opensPer100: per100(ev(p, "gift_open").eventCount, p.results.views),
    clicksPer100: per100(p.results.clicks, p.results.views),
  };
}

/** How much a KPI's base must be in both periods before its change counts as a takeaway. */
const MIN_BASE = 10;
function kpiBase(key: KpiKey, p: PeriodData): number {
  if (key === "visitors") return p.totals.activeUsers ?? 0;
  if (key === "quizzesFinished") return ev(p, "quiz_complete").eventCount;
  if (key === "quizzesPerTaker") return ev(p, "quiz_complete").totalUsers;
  return p.results.views;
}

export type Change = { kind: "up" | "down" | "flat"; pct: number } | { kind: "new" } | null;

/** Change against the previous period: a rounded percent, "new" when the previous value was 0 or missing. */
export function change(cur: number | null, prev: number | null): Change {
  if (cur == null || !isFinite(cur)) return null;
  if (prev == null || !isFinite(prev) || prev === 0) return cur > 0 ? { kind: "new" } : null;
  const pct = Math.round(((cur - prev) / prev) * 100);
  return { kind: pct > 0 ? "up" : pct < 0 ? "down" : "flat", pct };
}

/* ---------------- takeaways ---------------- */

/** (a) The KPI that moved the most against the previous period of the same length. */
export function biggestKpiChange(days: number, current: PeriodData, previous: PeriodData): string | null {
  const cur = kpis(current);
  const prev = kpis(previous);
  let best: { key: KpiKey; pct: number } | null = null;
  for (const key of KPI_KEYS) {
    if (kpiBase(key, current) < MIN_BASE || kpiBase(key, previous) < MIN_BASE) continue;
    const c = change(cur[key], prev[key]);
    if (!c || c.kind === "new" || c.kind === "flat") continue;
    if (!best || Math.abs(c.pct) > Math.abs(best.pct)) best = { key, pct: c.pct };
  }
  if (!best) return null;
  const verb = best.pct > 0 ? "rose" : "fell";
  return `${KPI_LABELS[best.key]} ${verb} ${Math.abs(best.pct)}% compared with the previous ${days} days, from ${fmtKpi(best.key, prev[best.key])} to ${fmtKpi(best.key, cur[best.key])}.`;
}

const LEAK_PHRASES: Record<string, string> = {
  "Started the quiz": "leave without starting the quiz",
  "Finished the quiz": "start the quiz but leave before finishing it",
  "Saw results": "finish the quiz but never reach the results",
  "Clicked to a store": "see results but leave without clicking to a store",
};

/**
 * (b) The funnel step that loses the largest share of all visitors. In an open
 * funnel people skip steps (shared links open results directly, cards have
 * their own Buy button), so only the first step is a clean loss there.
 */
export function biggestLeak(funnel: Funnel): string | null {
  const steps = funnel.steps;
  const visitors = steps[0]?.users ?? 0;
  if (visitors <= 0) return null;
  let best: { phrase: string; lost: number } | null = null;
  const last = funnel.closed ? steps.length - 1 : Math.min(1, steps.length - 1);
  for (let i = 1; i <= last; i++) {
    const phrase = LEAK_PHRASES[steps[i].name];
    const lost = steps[i - 1].users - steps[i].users;
    if (phrase && lost > 0 && (!best || lost > best.lost)) best = { phrase, lost };
  }
  if (!best) return null;
  const pct = Math.round((best.lost / visitors) * 100);
  return pct > 0 ? `${pct}% of visitors ${best.phrase}.` : null;
}

const MIN_SOURCE_VISITS = 10;

/** (c) The source whose visits click to a store most often, among sources with at least 10 visits. */
export function bestSource(sources: SourceRow[], allVisits: number, allClicks: number): string | null {
  const eligible = sources.filter((s) => s.sessions >= MIN_SOURCE_VISITS && s.sessionSource !== "(not set)");
  if (eligible.length < 2) return null;
  let best = eligible[0];
  for (const s of eligible) if (s.storeClicks / s.sessions > best.storeClicks / best.sessions) best = s;
  if (best.storeClicks <= 0) return null;
  const who = best.sessionSource === "(direct)" ? "Direct visits" : `Visits from ${best.sessionSource}`;
  const all = per100(allClicks, allVisits);
  const tail = all == null ? "." : `, compared with ${fmtRate(all)} per 100 across all sources.`;
  return `${who} had the most store clicks per visit, ${fmtRate(per100(best.storeClicks, best.sessions))} per 100 visits${tail}`;
}

export function takeaways(input: {
  days: number; current: PeriodData; previous: PeriodData; funnel: Funnel; sources: SourceRow[]; shareRecipients?: ShareBreakdown | null;
}): string[] {
  const { days, current, previous, funnel, sources, shareRecipients } = input;
  return [
    biggestKpiChange(days, current, previous),
    biggestLeak(funnel),
    bestSource(sources, current.totals.sessions ?? 0, ev(current, "gift_buy_click").eventCount),
    mostSharedRecipient(shareRecipients ?? null),
  ].filter((s): s is string => Boolean(s));
}

/** Funnel from event counts, for when GA's funnel report fails: each step counted on its own. */
export function fallbackFunnel(p: PeriodData): Funnel["steps"] {
  return [
    { name: "Visited", users: p.totals.activeUsers ?? 0 },
    { name: "Started the quiz", users: Math.max(ev(p, "quiz_start").totalUsers, ev(p, "quiz_step_view").totalUsers) },
    { name: "Finished the quiz", users: ev(p, "quiz_complete").totalUsers },
    { name: "Saw results", users: p.results.users },
    { name: "Clicked to a store", users: ev(p, "gift_buy_click").totalUsers },
  ];
}

/* ---------------- dates ---------------- */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toMs = (ymd: string) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)));
const fromMs = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
};

/** YYYYMMDD plus n days. */
export const addDays = (ymd: string, n: number) => fromMs(toMs(ymd) + n * DAY_MS);
const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS);
/** "2026-10-17" to GA's "20261017". */
export const compactDate = (iso: string) => iso.replace(/-/g, "");

/** Today's date (YYYYMMDD) in the GA property's time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}${get("month")}${get("day")}`;
  } catch {
    return fromMs(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
}

const emptyDay = (date: string): DailyRow => ({
  date, visitors: 0, quizStarters: 0, quizFinishers: 0, quizzes: 0, opens: 0, storeClicks: 0, resultsViews: 0, resultsUsers: 0, resultsClicks: 0,
});

/** One row per day from start to end; days GA left out (no data) count as zero. */
export function fillDays(rows: DailyRow[], start: string, end: string): DailyRow[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const out: DailyRow[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(byDate.get(d) ?? emptyDay(d));
  return out;
}

/* ---------------- before and after a change ---------------- */

const WINDOW_DAYS = 7;

export function windowStats(byDate: Map<string, DailyRow>, from: string, to: string): WindowStats {
  const sum = emptyDay(from);
  let days = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days++;
    const r = byDate.get(d);
    if (!r) continue;
    sum.visitors += r.visitors;
    sum.quizStarters += r.quizStarters;
    sum.quizFinishers += r.quizFinishers;
    sum.opens += r.opens;
    sum.resultsClicks += r.resultsClicks;
    sum.resultsViews += r.resultsViews;
  }
  return {
    days,
    visitorsPerDay: days ? sum.visitors / days : 0,
    startShare: share(sum.quizStarters, sum.visitors),
    finishShare: share(sum.quizFinishers, sum.visitors),
    clicksPer100: per100(sum.resultsClicks, sum.resultsViews),
    opensPer100: per100(sum.opens, sum.resultsViews),
  };
}

/**
 * For each date with changes: the 7 complete days before it against the days
 * after it (up to 7). The change day itself is left out, and so is today,
 * which is not over yet. `daily` covers seriesStart to today (YYYYMMDD).
 */
export function beforeAfter(daily: DailyRow[], seriesStart: string, today: string, changes: SiteChange[] = CHANGES): ChangeImpact[] {
  const byDate = new Map(daily.map((r) => [r.date, r]));
  const grouped = new Map<string, string[]>();
  for (const c of changes) grouped.set(c.date, [...(grouped.get(c.date) ?? []), c.title]);
  const yesterday = addDays(today, -1);

  const out: ChangeImpact[] = [];
  for (const [iso, titles] of [...grouped].sort((a, b) => a[0].localeCompare(b[0]))) {
    const d = compactDate(iso);
    if (d < seriesStart) continue;
    const beforeFrom = addDays(d, -WINDOW_DAYS);
    const before = beforeFrom >= seriesStart ? windowStats(byDate, beforeFrom, addDays(d, -1)) : null;
    const fullWeek = addDays(d, WINDOW_DAYS);
    const afterEnd = fullWeek < yesterday ? fullWeek : yesterday;
    const afterDays = Math.max(0, daysBetween(d, afterEnd));
    const status: ChangeStatus = d > today ? "future" : afterDays === 0 ? "waiting" : afterDays < WINDOW_DAYS ? "partial" : "complete";
    const after = afterDays > 0 ? windowStats(byDate, addDays(d, 1), afterEnd) : null;
    out.push({ date: iso, titles, status, afterDays, before, after });
  }
  return out;
}

/* ---------------- gifts ---------------- */

/** Per-gift numbers from GA rows of (eventName, gift_name, eventCount). */
export function giftStats(rows: { eventName: string; name: string; eventCount: number }[]): GiftStat[] {
  const m = new Map<string, GiftStat>();
  for (const r of rows) {
    if (!r.name || r.name === "(not set)") continue;
    const g = m.get(r.name) ?? { name: r.name, opens: 0, clicks: 0, copies: 0, seen: 0 };
    if (r.eventName === "gift_open") g.opens += r.eventCount;
    else if (r.eventName === "gift_buy_click") g.clicks += r.eventCount;
    else if (r.eventName === "gift_link_copy") g.copies += r.eventCount;
    else if (r.eventName === "gift_impression") g.seen += r.eventCount;
    m.set(r.name, g);
  }
  return [...m.values()].sort((a, b) => b.clicks - a.clicks || b.opens - a.opens);
}

/** A gift needs this many opens before a per-open rate means anything. */
const MIN_GIFT_OPENS = 3;

/** Gifts opened at least `minOpens` times whose clicks per open are below the all-gift rate, most opened first. */
export function lowClickGifts(stats: GiftStat[], minOpens = MIN_GIFT_OPENS): { perOpen: number | null; gifts: GiftStat[] } {
  const opens = stats.reduce((a, g) => a + g.opens, 0);
  const clicks = stats.reduce((a, g) => a + g.clicks, 0);
  const perOpen = opens > 0 ? clicks / opens : null;
  if (perOpen == null) return { perOpen, gifts: [] };
  const gifts = stats
    .filter((g) => g.opens >= minOpens && g.clicks / g.opens < perOpen)
    .sort((a, b) => b.opens - a.opens || a.clicks - b.clicks);
  return { perOpen, gifts };
}

/* ---------------- opened and seen ---------------- */

export type OpenedGift = { name: string; opens: number; pageViews: number; total: number; clicks: number; copies: number };

/**
 * Gifts by how often people went from a tile to the gift's details: detail
 * opens plus gift page views, most first. `taps` is gift_open from a results
 * card (top pick or grid) by gift name; while it is null (the source dimension
 * is unregistered), detail opens fall back to every gift_open, which includes
 * browsing with the modal's arrows.
 */
export function mostOpenedGifts(stats: GiftStat[], taps: Record<string, number> | null, pageViews: Record<string, number>, limit = 12): OpenedGift[] {
  const byName = new Map(stats.map((g) => [g.name, g]));
  const names = new Set([...byName.keys(), ...Object.keys(taps ?? {}), ...Object.keys(pageViews)]);
  names.delete("(not set)");
  return [...names]
    .map((name) => {
      const g = byName.get(name);
      const opens = taps ? taps[name] ?? 0 : g?.opens ?? 0;
      const views = pageViews[name] ?? 0;
      return { name, opens, pageViews: views, total: opens + views, clicks: g?.clicks ?? 0, copies: g?.copies ?? 0 };
    })
    .filter((g) => g.total > 0)
    .sort((a, b) => b.total - a.total || b.clicks - a.clicks)
    .slice(0, limit);
}

/** A card needs this many views before its taps per view mean anything. */
const MIN_SEEN = 20;

export type SeenGift = { name: string; seen: number; taps: number; tapsPer100Seen: number };

/**
 * Gifts seen at least `minSeen` times whose taps per 100 seen are below the
 * rate across all seen gifts, most seen first. Taps on gifts never seen (before
 * gift_impression existed) stay out of the rate.
 */
export function rarelyTappedGifts(stats: GiftStat[], taps: Record<string, number>, minSeen = MIN_SEEN): { per100: number | null; gifts: SeenGift[] } {
  const seenGifts = stats.filter((g) => g.seen > 0).map((g) => ({ name: g.name, seen: g.seen, taps: taps[g.name] ?? 0 }));
  const per100All = per100(seenGifts.reduce((a, g) => a + g.taps, 0), seenGifts.reduce((a, g) => a + g.seen, 0));
  if (per100All == null) return { per100: null, gifts: [] };
  const gifts = seenGifts
    .map((g) => ({ ...g, tapsPer100Seen: (g.taps / g.seen) * 100 }))
    .filter((g) => g.seen >= minSeen && g.tapsPer100Seen < per100All)
    .sort((a, b) => b.seen - a.seen || a.taps - b.taps);
  return { per100: per100All, gifts };
}

/* ---------------- sharing ---------------- */

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

/** One period of sharing: results shares, gift links copied, and opens of shared links. */
export type ShareTotals = {
  /** Results shares that worked: gift_share events less the ones with method "failed". */
  resultsShares: number;
  /** Results shares through the share sheet, and copied; null until the method dimension is registered. */
  shared: number | null;
  copied: number | null;
  giftCopies: number;
  /** Opens of shared links, results and gift together (share_open). */
  opens: number;
  /** Opens by share_type; null until the share_type dimension is registered. */
  resultsOpens: number | null;
  giftOpens: number | null;
  /** Opens per share, both kinds together. Can pass 1: one share sheet post reaches many people. */
  opensPerShare: number | null;
  opensPerResultsShare: number | null;
  opensPerGiftCopy: number | null;
};

/**
 * Sharing totals for a period. `methods` is gift_share counts by method and
 * `openTypes` share_open counts by share_type, each null while its dimension
 * is unregistered. Days before a dimension was registered report it as
 * "(not set)", so results shares are all shares less the known failures.
 */
export function shareTotals(p: PeriodData, methods: Record<string, number> | null, openTypes: Record<string, number> | null): ShareTotals {
  const resultsShares = Math.max(0, ev(p, "gift_share").eventCount - (methods?.failed ?? 0));
  const giftCopies = ev(p, "gift_link_copy").eventCount;
  const opens = ev(p, "share_open").eventCount;
  const resultsOpens = openTypes ? openTypes.results ?? 0 : null;
  const giftOpens = openTypes ? openTypes.gift ?? 0 : null;
  return {
    resultsShares,
    shared: methods ? methods.shared ?? 0 : null,
    copied: methods ? methods.copied ?? 0 : null,
    giftCopies,
    opens,
    resultsOpens,
    giftOpens,
    opensPerShare: ratio(opens, resultsShares + giftCopies),
    opensPerResultsShare: resultsOpens == null ? null : ratio(resultsOpens, resultsShares),
    opensPerGiftCopy: giftOpens == null ? null : ratio(giftOpens, giftCopies),
  };
}

export type CopiedGift = { name: string; copies: number; opens: number; copiesPer100Opens: number | null };

/** Gifts by link copies, most copied first. The per-open rate needs 3 opens (opens happen on results; gift page copies have none). */
export function mostCopiedGifts(stats: GiftStat[], limit = 12): CopiedGift[] {
  return stats
    .filter((g) => g.copies > 0)
    .sort((a, b) => b.copies - a.copies || b.opens - a.opens)
    .slice(0, limit)
    .map((g) => ({ name: g.name, copies: g.copies, opens: g.opens, copiesPer100Opens: g.opens >= MIN_GIFT_OPENS ? per100(g.copies, g.opens) : null }));
}

export type ShareSegment = { value: string; shares: number; quizzes: number; per100: number | null };
/** Results shares and finished quizzes per answer (a recipient or an occasion), and the rate across all of them. */
export type ShareBreakdown = { segments: ShareSegment[]; shares: number; quizzes: number; per100: number | null };

/** Shares per 100 finished quizzes, or null under MIN_BASE quizzes (a few quizzes make a wild rate). */
const shareRate = (shares: number, quizzes: number) => (quizzes >= MIN_BASE ? per100(shares, quizzes) : null);

/** From GA rows of (eventName, answer value, eventCount) for gift_share and quiz_complete. */
export function shareBreakdown(rows: { eventName: string; value: string; eventCount: number }[]): ShareBreakdown {
  const m = new Map<string, ShareSegment>();
  for (const r of rows) {
    if (!r.value || r.value === "(not set)") continue;
    const s = m.get(r.value) ?? { value: r.value, shares: 0, quizzes: 0, per100: null };
    if (r.eventName === "gift_share") s.shares += r.eventCount;
    else if (r.eventName === "quiz_complete") s.quizzes += r.eventCount;
    m.set(r.value, s);
  }
  const segments = [...m.values()]
    .map((s) => ({ ...s, per100: shareRate(s.shares, s.quizzes) }))
    .sort((a, b) => b.shares - a.shares || b.quizzes - a.quizzes);
  const shares = segments.reduce((a, s) => a + s.shares, 0);
  const quizzes = segments.reduce((a, s) => a + s.quizzes, 0);
  return { segments, shares, quizzes, per100: shareRate(shares, quizzes) };
}

const RECIPIENT_PHRASES: Record<string, string> = {
  partner: "a partner", parent: "a parent", child: "a child", grandparent: "a grandparent", sibling: "a sibling",
  friend: "a friend", coworker: "a coworker", mentor: "a mentor or teacher", self: "themselves",
};
/** How far above the average a recipient's share rate must be to make a takeaway. */
const MIN_SHARE_LIFT = 1.5;
/** Shares the winning recipient needs itself, so one share in a small group can't make the sentence. */
const MIN_SEGMENT_SHARES = 5;

/**
 * (d) The recipient whose picks get shared most often per finished quiz. It
 * needs 10+ quizzes and 5+ shares of its own, at least 10 shares counted in
 * all, another recipient with 10+ quizzes to compare with, and a rate at
 * least 1.5 times the rate across all recipients.
 */
export function mostSharedRecipient(b: ShareBreakdown | null): string | null {
  if (!b || b.per100 == null || b.per100 <= 0 || b.shares < MIN_BASE) return null;
  const rated = b.segments.filter((s): s is ShareSegment & { per100: number } => s.per100 != null);
  const candidates = rated.filter((s) => s.shares >= MIN_SEGMENT_SHARES);
  if (rated.length < 2 || !candidates.length) return null;
  const best = candidates.reduce((a, s) => (s.per100 > a.per100 ? s : a));
  const lift = best.per100 / b.per100;
  if (lift < MIN_SHARE_LIFT) return null;
  const who = RECIPIENT_PHRASES[best.value] ?? best.value;
  return `People shopping for ${who} shared their picks ${fmtRate(lift)} times as often as average, ${fmtRate(best.per100)} shares per 100 finished quizzes compared with ${fmtRate(b.per100)} across all recipients.`;
}

/* ---------------- the overview: shoppers, clicks, and what to do next ---------------- */

/** Where on the site a store click happened. */
export type PlaceKey = "results" | "giftPages" | "posts" | "other";
export type Places = Record<PlaceKey, number>;

const GIFT_PAGE = /^\/gift\/(r\d+)\/?$/;
const POST_PAGE = /^\/blog\/([a-z0-9-]+)\/?$/;

export function placeOf(path: string): PlaceKey {
  if (/^\/results(\/|$)/.test(path)) return "results";
  if (/^\/gift\//.test(path)) return "giftPages";
  if (/^\/blog(\/|$)/.test(path)) return "posts";
  return "other";
}

export function clickPlaces(rows: { page: string; count: number }[]): Places {
  const out: Places = { results: 0, giftPages: 0, posts: 0, other: 0 };
  for (const r of rows) out[placeOf(r.page)] += r.count;
  return out;
}

/** One finished seven-day stretch of the daily series. */
export type Week = { start: string; end: string; people: number; resultsClicks: number; otherClicks: number };

/** Seven-day stretches ending yesterday, oldest first, so no bar is ever a part week. People are counted once per day. */
export function shopWeeks(days: DailyRow[], today: string, count = 8): Week[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const first = days.reduce((a, d) => (d.date < a ? d.date : a), today);
  const out: Week[] = [];
  for (let end = addDays(today, -1), i = 0; i < count; i++, end = addDays(end, -7)) {
    const start = addDays(end, -6);
    if (start < first) break;
    const w: Week = { start, end, people: 0, resultsClicks: 0, otherClicks: 0 };
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const r = byDate.get(d);
      if (!r) continue;
      w.people += r.resultsUsers;
      w.resultsClicks += r.resultsClicks;
      w.otherClicks += Math.max(0, r.storeClicks - r.resultsClicks);
    }
    out.unshift(w);
  }
  return out;
}

/** Visits that began on a page, and the store clicks made in those visits. */
export type Landing = { page: string; visits: number; clicks: number };
export type LandingGroup = { key: string; label: string; visits: number; clicks: number; href?: string };
export type PostRow = { slug: string; title: string; visits: number; clicks: number };

/** A gift page gets its own row when it brings at least this share of all store clicks. */
const BIG_SHARE = 0.2;

/** Landing pages in the groups Dalia can act on. One gift page with a big share of the clicks stands alone. */
export function landingGroups(rows: Landing[], giftNames: Record<string, string>): LandingGroup[] {
  const all = rows.reduce((a, r) => a + r.clicks, 0);
  const groups = new Map<string, LandingGroup>();
  const add = (key: string, label: string, r: Landing, href?: string) => {
    const g = groups.get(key) ?? { key, label, visits: 0, clicks: 0, href };
    g.visits += r.visits;
    g.clicks += r.clicks;
    groups.set(key, g);
  };
  for (const r of rows) {
    const gift = r.page.match(GIFT_PAGE)?.[1];
    if (gift && all > 0 && r.clicks / all >= BIG_SHARE) add(gift, `${giftNames[gift] ?? gift} (gift page)`, r, `/gift/${gift}`);
    else if (gift) add("gifts", "Other gift pages", r);
    else if (r.page === "/") add("home", "Home page", r, "/");
    else if (/^\/blog(\/|$)/.test(r.page)) add("posts", "Blog posts", r, "/blog");
    else if (r.page.startsWith("/quiz")) add("quiz", "Quiz", r, "/quiz");
    else if (r.page.startsWith("/results")) add("results", "Results (shared or saved links)", r);
    else if (r.page.startsWith("/brands")) add("brands", "For brands (not shoppers)", r, "/brands");
    else add("rest", "Everything else", r);
  }
  return [...groups.values()].sort((a, b) => b.visits - a.visits);
}

export function postRows(rows: Landing[], titles: Record<string, string>): PostRow[] {
  const m = new Map<string, PostRow>();
  for (const r of rows) {
    const slug = r.page.match(POST_PAGE)?.[1];
    if (!slug || !titles[slug]) continue;
    const p = m.get(slug) ?? { slug, title: titles[slug], visits: 0, clicks: 0 };
    p.visits += r.visits;
    p.clicks += r.clicks;
    m.set(slug, p);
  }
  return [...m.values()].sort((a, b) => b.visits - a.visits || b.clicks - a.clicks);
}

/** A gift people clicked through to a store; `hasAmazon` is null when the gift is no longer live. */
export type ClickedGift = { id: string | null; name: string; clicks: number; hasAmazon: boolean | null };

export function clickedGifts(gifts: { name: string; clicks: number }[], catalog: { id: string; name: string; hasAmazon: boolean }[]): ClickedGift[] {
  const byName = new Map(catalog.map((g) => [g.name, g]));
  return gifts
    .filter((g) => g.clicks > 0 && g.name && g.name !== "(not set)")
    .map((g) => {
      const live = byName.get(g.name);
      return { id: live?.id ?? null, name: g.name, clicks: g.clicks, hasAmazon: live ? live.hasAmazon : null };
    })
    .sort((x, y) => y.clicks - x.clicks || x.name.localeCompare(y.name));
}

/** One store people clicked through to from gifts that aren't sold on Amazon, or whose brand link they chose over Amazon. */
export type StoreClicks = { host: string; clicks: number; gifts: { id: string; name: string; clicks: number }[] };
export type BrandClicks = {
  /** Most clicked first. */
  stores: StoreClicks[];
  /** Clicks to a brand's store from gifts that have since left the site, so the store isn't known. */
  unknown: number;
};

/**
 * Clicks to brands' own stores, by store. Amazon clicks are left out, since a
 * brand's partner program only pays for visits to its own store. Gifts are
 * grouped by the store they link to, not their brand: a Jellycat plush sold by
 * Crate & Barrel counts for Crate & Barrel.
 */
export function brandClicks(
  clicks: { name: string; destination: string; clicks: number }[],
  catalog: { id: string; name: string; host: string }[],
): BrandClicks {
  const byName = new Map(catalog.map((g) => [g.name, g]));
  const stores = new Map<string, StoreClicks>();
  let unknown = 0;
  for (const c of clicks) {
    if (c.destination !== "brand" || c.clicks <= 0) continue;
    const g = byName.get(c.name);
    if (!g || !g.host) { unknown += c.clicks; continue; }
    const s = stores.get(g.host) ?? { host: g.host, clicks: 0, gifts: [] };
    s.clicks += c.clicks;
    s.gifts.push({ id: g.id, name: g.name, clicks: c.clicks });
    stores.set(g.host, s);
  }
  const list = [...stores.values()].sort((a, b) => b.clicks - a.clicks || a.host.localeCompare(b.host));
  for (const s of list) s.gifts.sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name));
  return { stores: list, unknown };
}

export type ChannelRow = { channel: string; visits: number; clicks: number };

export type Overview = {
  /** People who saw a results page. */
  people: { current: number; previous: number };
  places: { current: Places; previous: Places };
  /** Store clicks that went to Amazon, the only ones that can pay a commission. */
  amazon: { current: number; previous: number } | null;
  weeks: Week[];
  channels: ChannelRow[];
  landings: LandingGroup[];
  posts: PostRow[];
  clicked: ClickedGift[] | null;
  /** Clicks to brands' own stores, for the partner programs card. Null until GA reports both details. */
  brandClicks: BrandClicks | null;
  /** Taps on "More gifts like this" on gift pages. */
  relatedOpens: number;
  /** People who asked for more ideas on results. */
  requests: number;
};

export const placeTotal = (p: Places) => p.results + p.giftPages + p.posts + p.other;

export type NextStep = { key: string; title: string; why: string; href?: string; link?: string };

/** Both periods need this many people on results before their click rates are compared. */
const MIN_PEOPLE = 50;
const MIN_POST_VISITS = 20;
const MIN_POST_CLICKS = 5;
const nameList = (names: string[], max = 4) => {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(", ")}, and ${more} more`;
  if (shown.length < 3) return shown.join(" and ");
  return `${shown.slice(0, -1).join(", ")}, and ${shown[shown.length - 1]}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/** What to work on, most valuable first. Each step needs enough data behind it, so a quiet week can come back empty. */
export function nextSteps(o: Overview, days: number): NextStep[] {
  const out: NextStep[] = [];
  const all = placeTotal(o.places.current);

  const now = o.people.current >= MIN_PEOPLE ? per100(o.places.current.results, o.people.current) : null;
  const before = o.people.previous >= MIN_PEOPLE ? per100(o.places.previous.results, o.people.previous) : null;
  if (now != null && before != null && now < before * 0.75) {
    out.push({
      key: "results-rate",
      title: "Find out why fewer people click through from their results",
      why: `Every 100 people who saw results made ${fmtRate(now)} store clicks, down from ${fmtRate(before)} in the ${days} days before. Try the most common searches yourself and look hard at the first 10 gifts.`,
      href: "/quiz", link: "Open the quiz",
    });
  }

  const big = o.clicked?.find((g) => all > 0 && g.clicks / all >= BIG_SHARE && g.hasAmazon === false);
  if (big) {
    out.push({
      key: "big-non-earner",
      title: `Turn ${big.name} traffic into something that earns`,
      why: `It gets ${fmt(big.clicks)} of ${fmt(all)} store clicks (${fmtShare(big.clicks / all)}) and has no Amazon link, so none of them can pay. Across all gift pages, people tapped More gifts like this only ${plural(o.relatedOpens, "time")}. Try showing gifts with Amazon links near the top of that page.`,
      ...(big.id ? { href: `/gift/${big.id}`, link: "Open its gift page" } : {}),
    });
  }

  const best = o.posts.filter((p) => p.visits >= MIN_POST_VISITS && p.clicks >= MIN_POST_CLICKS).sort((a, b) => b.clicks / b.visits - a.clicks / a.visits)[0];
  const quiet = o.posts.filter((p) => p.visits >= MIN_POST_VISITS && p.clicks === 0);
  if (quiet.length) {
    out.push({
      key: "quiet-posts",
      title: `Fix ${plural(quiet.length, "post")} that ${quiet.length === 1 ? "gets" : "get"} readers but no store clicks`,
      why: `${nameList(quiet.map((p) => `“${p.title}” (${plural(p.visits, "visit")})`), 3)}.${best ? ` For comparison, “${best.title}” got ${plural(best.clicks, "store click")} from ${plural(best.visits, "visit")}.` : ""}`,
      href: `/blog/${quiet[0].slug}`, link: "Open the busiest one",
    });
  }

  const unpaid = (o.clicked ?? []).filter((g) => g.hasAmazon === false && g !== big);
  if (unpaid.length) {
    const clicks = unpaid.reduce((a, g) => a + g.clicks, 0);
    out.push({
      key: "no-amazon",
      title: `Find an Amazon link or an affiliate program for ${plural(unpaid.length, "clicked gift")}`,
      why: `${unpaid.length === 1 ? "It" : "Together they"} got ${plural(clicks, "store click")} that can't pay: ${nameList(unpaid.map((g) => g.name))}.`,
    });
  }

  if (o.requests >= 5) {
    out.push({
      key: "requests",
      title: `Read what ${fmt(o.requests)} people asked for`,
      why: "They saw their results and still wanted more ideas. Their searches are in the Requests tab of the catalog sheet.",
    });
  }
  return out;
}

/** What the tiles add up to, in plain words: more or fewer shoppers, clicking more or less often, and how much of it can earn. */
export function headline(o: Overview, days: number): string {
  if (!o.people.current) return "Nobody saw results in this period.";
  const way = (cur: number | null, prev: number | null) => {
    const c = change(cur, prev);
    return !c || c.kind === "flat" ? 0 : c.kind === "down" ? -1 : 1;
  };
  const people = way(o.people.current, o.people.previous);
  const rate = way(per100(o.places.current.results, o.people.current), per100(o.places.previous.results, o.people.previous));
  const who = people ? `${people > 0 ? "More" : "Fewer"} people saw gift results than in the ${days} days before` : `About as many people saw gift results as in the ${days} days before`;
  const joiner = people && rate && people !== rate ? "but" : "and";
  const how = rate ? (rate > 0 ? "more often" : "less often") : "about as often";
  const all = placeTotal(o.places.current);
  const earning = o.amazon && all ? ` ${fmtShare(o.amazon.current / all)} of store clicks went to Amazon, the only ones that can earn a commission.` : "";
  return `${who}, ${joiner} they clicked through to stores ${how}.${earning}`;
}
