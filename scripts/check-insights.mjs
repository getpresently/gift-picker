#!/usr/bin/env node
/**
 * Checks the pure math behind the /review Analytics tab (src/data/insights.ts)
 * on hand-made cases: KPI changes, the takeaways, the before/after windows
 * around site changes, the per-gift lists (opened, seen, clicked), and sharing.
 * Also runs the worker behind the tab (workers-site/analytics.js) against a
 * stand-in for Google, to check which reports leave out bots.
 *
 *   node scripts/check-insights.mjs
 *
 * Bundles insights.ts with the esbuild that ships with Vite, so nothing extra
 * needs installing. Exits 1 if any check fails.
 */
import { build } from "esbuild";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "insights-")), "insights.mjs");
await build({ entryPoints: [path.join(root, "src/data/insights.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const I = await import(out);
const partnersOut = path.join(path.dirname(out), "partners.mjs");
await build({ entryPoints: [path.join(root, "src/data/partners.ts")], bundle: true, format: "esm", platform: "node", outfile: partnersOut, logLevel: "error" });
const P = await import(partnersOut);

let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err.message.split("\n").join("\n      ")}`);
  }
};

const period = ({ visitors = 0, sessions = 0, events = {}, views = 0, seconds = 0, users = 0, clicks = 0 } = {}) => ({
  totals: { activeUsers: visitors, sessions },
  events: Object.fromEntries(Object.entries(events).map(([k, [eventCount, totalUsers]]) => [k, { eventCount, totalUsers }])),
  results: { views, seconds, users, clicks },
});

/* ---------- change() and KPI values ---------- */

check("change: up, down, flat, new, and nothing", () => {
  assert.deepEqual(I.change(120, 100), { kind: "up", pct: 20 });
  assert.deepEqual(I.change(75, 100), { kind: "down", pct: -25 });
  assert.deepEqual(I.change(100.2, 100), { kind: "flat", pct: 0 });
  assert.deepEqual(I.change(5, 0), { kind: "new" }, "zero previous period reads as new");
  assert.deepEqual(I.change(5, null), { kind: "new" }, "missing previous rate reads as new");
  assert.equal(I.change(0, 0), null, "nothing in either period shows no change line");
  assert.equal(I.change(null, 4), null);
});

check("kpis: rates are null when there is nothing to divide by", () => {
  const k = I.kpis(period({ visitors: 0 }));
  assert.equal(k.visitors, 0);
  assert.equal(k.quizzesPerTaker, null);
  assert.equal(k.resultsSeconds, null);
  assert.equal(k.clicksPer100, null);
  assert.equal(I.fmtKpi("clicksPer100", null), "n/a");
});

check("kpis: values from a normal period", () => {
  const k = I.kpis(period({ visitors: 500, events: { quiz_complete: [300, 200], gift_open: [400, 90], gift_buy_click: [180, 130] }, views: 250, seconds: 25000, clicks: 50 }));
  assert.equal(k.quizzesPerTaker, 1.5);
  assert.equal(k.resultsSeconds, 100);
  assert.equal(k.opensPer100, 160);
  assert.equal(k.clicksPer100, 20, "only the 50 clicks made on results, not all 180");
  assert.equal(I.fmtKpi("resultsSeconds", 100), "1m 40s");
});

/* ---------- takeaways ---------- */

const cur = period({ visitors: 1400, sessions: 1700, events: { quiz_complete: [800, 600], gift_open: [900, 300], gift_buy_click: [200, 120] }, views: 1000, seconds: 100000, clicks: 200 });
const prev = period({ visitors: 1000, sessions: 1200, events: { quiz_complete: [700, 520], gift_open: [800, 260], gift_buy_click: [100, 70] }, views: 900, seconds: 90000, clicks: 100 });

check("takeaway (a): the biggest KPI change wins", () => {
  // clicks per 100 views: 20 vs 11.1 (+80%) beats visitors (+40%)
  assert.equal(
    I.biggestKpiChange(30, cur, prev),
    "Store clicks per 100 results views rose 80% compared with the previous 30 days, from 11 to 20.",
  );
});

check("takeaway (a): a zero previous period gives no percent sentence", () => {
  assert.equal(I.biggestKpiChange(7, cur, period()), null);
});

check("takeaway (a): tiny bases are ignored", () => {
  const a = period({ visitors: 8, events: { quiz_complete: [4, 3] }, views: 4 });
  const b = period({ visitors: 3, events: { quiz_complete: [1, 1] }, views: 1 });
  assert.equal(I.biggestKpiChange(7, a, b), null);
});

const steps = (closed, users) => ({
  closed,
  steps: ["Visited", "Started the quiz", "Finished the quiz", "Saw results", "Clicked to a store"].map((name, i) => ({ name, users: users[i] })),
});

check("takeaway (b): the step that loses the most visitors", () => {
  assert.equal(I.biggestLeak(steps(true, [1000, 280, 200, 195, 60])), "72% of visitors leave without starting the quiz.");
  assert.equal(I.biggestLeak(steps(true, [1000, 900, 800, 790, 250])), "54% of visitors see results but leave without clicking to a store.");
});

check("takeaway (b): an open funnel only judges the first step", () => {
  // Saw results > finished (shared links), clicks > opens (card Buy buttons): only visit -> start counts.
  assert.equal(I.biggestLeak(steps(false, [1000, 600, 400, 700, 300])), "40% of visitors leave without starting the quiz.");
  assert.equal(I.biggestLeak(steps(true, [0, 0, 0, 0, 0])), null, "no visitors, no sentence");
});

const src = (sessionSource, sessions, storeClicks) => ({ sessionSource, sessions, engagedSessions: 0, storeClicks });

check("takeaway (c): best source among those with 10+ visits", () => {
  const s = [src("google", 400, 40), src("producthunt.com", 200, 36), src("reddit.com", 6, 5), src("t.co", 0, 0)];
  assert.equal(
    I.bestSource(s, 1000, 100),
    "Visits from producthunt.com had the most store clicks per visit, 18 per 100 visits, compared with 10 per 100 across all sources.",
  );
});

check("takeaway (c): direct traffic, a lone source, and a 0-visit source", () => {
  assert.match(I.bestSource([src("(direct)", 50, 9), src("google", 50, 2)], 100, 11), /^Direct visits had the most/);
  assert.equal(I.bestSource([src("google", 50, 5), src("t.co", 0, 0)], 50, 5), null, "needs two sources with 10+ visits");
  assert.equal(I.bestSource([src("google", 50, 0), src("t.co", 40, 0)], 90, 0), null, "no clicks anywhere, no sentence");
});

check("takeaways: three without share data, none invented", () => {
  const t = I.takeaways({ days: 30, current: cur, previous: prev, funnel: steps(true, [1000, 280, 200, 195, 60]), sources: [src("google", 400, 40), src("producthunt.com", 200, 36)] });
  assert.equal(t.length, 3);
  assert.deepEqual(I.takeaways({ days: 7, current: period(), previous: period(), funnel: { closed: false, steps: [] }, sources: [] }), []);
});

/* ---------- dates and before/after windows ---------- */

check("dates: addDays across months and todayIn a time zone", () => {
  assert.equal(I.addDays("20261031", 1), "20261101");
  assert.equal(I.addDays("20260301", -1), "20260228");
  // 2026-10-17 23:30 UTC is already the 18th in Jerusalem and still the 17th in New York
  const t = new Date(Date.UTC(2026, 9, 17, 23, 30));
  assert.equal(I.todayIn("Asia/Jerusalem", t), "20261018");
  assert.equal(I.todayIn("America/New_York", t), "20261017");
  assert.equal(I.todayIn("Not/A_Zone", t), "20261017", "bad zone falls back to UTC");
});

const today = "20261017";
const start = I.addDays(today, -89);
// Visitors are 10 a day before Oct 10 and 20 from Oct 10; every day has the same rates.
const daily = I.fillDays(
  Array.from({ length: 90 }, (_, i) => {
    const date = I.addDays(start, i);
    const v = date >= "20261010" ? 20 : 10;
    return { date, visitors: v, quizStarters: v / 2, quizFinishers: v / 4, quizzes: v / 4, opens: v, storeClicks: v, resultsViews: v / 2, resultsUsers: v / 4, resultsClicks: v / 10 };
  }).filter((d) => d.date !== "20261005"), // a day GA left out (no traffic)
  start,
  today,
);

check("fillDays: a missing day comes back as zeros", () => {
  assert.equal(daily.length, 90);
  assert.equal(daily.find((d) => d.date === "20261005").visitors, 0);
});

check("beforeAfter: full week, partial week, today, yesterday, future, and a gap day", () => {
  const out = I.beforeAfter(daily, start, today, [
    { date: "2026-10-09", title: "Nine" },
    { date: "2026-10-10", title: "Ten" },
    { date: "2026-10-10", title: "Ten again" },
    { date: "2026-10-14", title: "Fourteen" },
    { date: "2026-10-16", title: "Yesterday" },
    { date: "2026-10-17", title: "Today" },
    { date: "2026-10-20", title: "Future" },
    { date: "2026-01-01", title: "Before the series" },
  ]);
  const by = Object.fromEntries(out.map((c) => [c.date, c]));
  assert.equal(by["2026-01-01"], undefined, "changes older than the 90-day series are left out");

  const nine = by["2026-10-09"];
  assert.equal(nine.status, "complete", "Oct 10 to 16 are seven finished days");
  assert.equal(nine.afterDays, 7);
  assert.equal(nine.after.days, 7);

  const ten = by["2026-10-10"];
  assert.deepEqual(ten.titles, ["Ten", "Ten again"], "same-day changes are grouped");
  assert.equal(ten.status, "partial", "the 7th day after (Oct 17) is today, which is not over");
  assert.equal(ten.afterDays, 6);
  assert.equal(ten.before.days, 7);
  // Oct 3 to 9 with Oct 5 missing: 6 days of 10 visitors over 7 days
  assert.equal(ten.before.visitorsPerDay, 60 / 7);
  assert.equal(ten.after.visitorsPerDay, 20);

  const fourteen = by["2026-10-14"];
  assert.equal(fourteen.status, "partial");
  assert.equal(fourteen.afterDays, 2, "Oct 15 and 16; today does not count");
  assert.equal(fourteen.after.startShare, 0.5);
  assert.equal(fourteen.after.clicksPer100, 20);

  for (const d of ["2026-10-16", "2026-10-17"]) {
    assert.equal(by[d].status, "waiting", `${d}: no finished day after it yet`);
    assert.equal(by[d].after, null);
  }
  assert.equal(by["2026-10-20"].status, "future");
  assert.equal(by["2026-10-20"].after, null);
});

check("beforeAfter: a change whose week before starts before the series has no before numbers", () => {
  const [c] = I.beforeAfter(daily, start, today, [{ date: `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`, title: "First day" }]);
  assert.equal(c.before, null);
  assert.equal(c.status, "complete");
});

check("windowStats: no visitors or views gives n/a rates, not NaN", () => {
  const w = I.windowStats(new Map(), "20261001", "20261007");
  assert.equal(w.visitorsPerDay, 0);
  assert.equal(w.startShare, null);
  assert.equal(w.clicksPer100, null);
  assert.equal(I.fmtShare(w.startShare), "n/a");
});

/* ---------- gifts ---------- */

check("giftStats and lowClickGifts", () => {
  const rows = [
    ["A", 100, 30], ["B", 50, 2], ["C", 10, 1], ["D", 2, 0], ["E", 4, 3], ["(not set)", 500, 1],
  ].flatMap(([name, o, c]) => [{ eventName: "gift_open", name, eventCount: o }, { eventName: "gift_buy_click", name, eventCount: c }]);
  const stats = I.giftStats(rows);
  assert.equal(stats.length, 5, "(not set) is dropped");
  assert.equal(stats[0].name, "A", "sorted by clicks");
  const low = I.lowClickGifts(stats);
  assert.equal(low.perOpen, 36 / 166);
  assert.deepEqual(low.gifts.map((g) => g.name), ["B", "C"], "D has under 3 opens; A and E click above the average");
  assert.deepEqual(I.lowClickGifts([]), { perOpen: null, gifts: [] });
});

/* ---------- opened and seen ---------- */

const statRows = (list) => list.flatMap(([name, opens, clicks, copies, seen]) => [
  { eventName: "gift_open", name, eventCount: opens }, { eventName: "gift_buy_click", name, eventCount: clicks },
  { eventName: "gift_link_copy", name, eventCount: copies }, { eventName: "gift_impression", name, eventCount: seen },
]);

check("giftStats counts gift_impression as times seen", () => {
  const [a] = I.giftStats(statRows([["A", 5, 1, 0, 40]]));
  assert.deepEqual(a, { name: "A", opens: 5, clicks: 1, copies: 0, seen: 40 });
});

check("mostOpenedGifts: tile taps plus gift page views, most first", () => {
  const stats = I.giftStats(statRows([["A", 30, 6, 1, 200], ["B", 12, 1, 0, 150], ["C", 2, 0, 3, 40], ["D", 0, 0, 0, 90]]));
  // A's 30 opens include arrow browsing; only 20 were taps on its tile. E was only ever visited on its gift page.
  const out = I.mostOpenedGifts(stats, { A: 20, B: 10, C: 1, "(not set)": 7 }, { A: 4, C: 15, E: 9, "(not set)": 3 });
  assert.deepEqual(out.map((g) => [g.name, g.opens, g.pageViews, g.total]), [["A", 20, 4, 24], ["C", 1, 15, 16], ["B", 10, 0, 10], ["E", 0, 9, 9]]);
  assert.deepEqual(out[0], { name: "A", opens: 20, pageViews: 4, total: 24, clicks: 6, copies: 1 });
  assert.ok(!out.some((g) => g.name === "D"), "seen but never opened stays out");
  assert.equal(I.mostOpenedGifts(stats, { A: 20, B: 10 }, {}, 1).length, 1);
});

check("mostOpenedGifts: without the source dimension, every gift_open counts", () => {
  const stats = I.giftStats(statRows([["A", 30, 6, 1, 200], ["B", 12, 1, 0, 150]]));
  assert.deepEqual(I.mostOpenedGifts(stats, null, { B: 25 }).map((g) => [g.name, g.opens, g.total]), [["B", 12, 37], ["A", 30, 30]]);
  assert.deepEqual(I.mostOpenedGifts([], null, {}), []);
});

check("rarelyTappedGifts: below the all-gift rate, seen 20+ times, most seen first", () => {
  const stats = I.giftStats(statRows([["A", 0, 0, 0, 200], ["B", 0, 0, 0, 100], ["C", 0, 0, 0, 19], ["D", 0, 0, 0, 50], ["E", 0, 0, 0, 0]]));
  // all seen gifts: 30 + 2 + 0 + 2 = 34 taps over 369 seen; E's taps came before gift_impression existed
  const out = I.rarelyTappedGifts(stats, { A: 30, B: 2, D: 2, E: 40 });
  assert.equal(out.per100, (34 / 369) * 100);
  assert.deepEqual(out.gifts.map((g) => [g.name, g.seen, g.taps, g.tapsPer100Seen]), [["B", 100, 2, 2], ["D", 50, 2, 4]],
    "A taps above the average; C was seen only 19 times; E never seen");
});

check("rarelyTappedGifts: nothing seen yet gives n/a and no list", () => {
  assert.deepEqual(I.rarelyTappedGifts([], {}), { per100: null, gifts: [] });
  const stats = I.giftStats(statRows([["A", 10, 2, 0, 0]]));
  assert.deepEqual(I.rarelyTappedGifts(stats, { A: 10 }), { per100: null, gifts: [] });
  const none = I.rarelyTappedGifts(I.giftStats(statRows([["A", 0, 0, 0, 30], ["B", 0, 0, 0, 30]])), {});
  assert.equal(none.per100, 0);
  assert.deepEqual(none.gifts, [], "no taps anywhere: nothing is below the average");
});

/* ---------- sharing ---------- */

check("shareTotals: no shares at all gives zeros and n/a rates, not NaN", () => {
  const t = I.shareTotals(period(), {}, {});
  assert.deepEqual(
    [t.resultsShares, t.shared, t.copied, t.giftCopies, t.opens, t.resultsOpens, t.giftOpens],
    [0, 0, 0, 0, 0, 0, 0],
  );
  assert.equal(t.opensPerShare, null);
  assert.equal(t.opensPerResultsShare, null);
  assert.equal(t.opensPerGiftCopy, null);
  assert.equal(I.fmtRate(t.opensPerShare), "n/a");
});

check("shareTotals: failed copies are not shares; unsplit days still count", () => {
  const p = period({ events: { gift_share: [50, 40], gift_link_copy: [30, 25], share_open: [120, 90] } });
  // 8 shares from before method was registered report as (not set)
  const t = I.shareTotals(p, { shared: 14, copied: 26, failed: 2, "(not set)": 8 }, { results: 60, gift: 45, "(not set)": 15 });
  assert.equal(t.resultsShares, 48);
  assert.equal(t.shared, 14);
  assert.equal(t.copied, 26);
  assert.equal(t.opensPerShare, 120 / 78);
  assert.equal(t.opensPerResultsShare, 60 / 48);
  assert.equal(t.opensPerGiftCopy, 1.5);
});

check("shareTotals: unregistered method and share_type give null splits, totals still count", () => {
  const p = period({ events: { gift_share: [12, 10], gift_link_copy: [3, 3], share_open: [9, 9] } });
  const t = I.shareTotals(p, null, null);
  assert.equal(t.resultsShares, 12, "without method, failed copies cannot be taken out");
  assert.equal(t.shared, null);
  assert.equal(t.copied, null);
  assert.equal(t.resultsOpens, null);
  assert.equal(t.giftOpens, null);
  assert.equal(t.opensPerResultsShare, null);
  assert.equal(t.opensPerShare, 9 / 15);
});

check("shareTotals: a previous period with no shares reads as new", () => {
  const cur = I.shareTotals(period({ events: { gift_share: [6, 6], share_open: [4, 4] } }), { shared: 2, copied: 4 }, { results: 4 });
  const prev = I.shareTotals(period(), { }, { });
  assert.deepEqual(I.change(cur.resultsShares, prev.resultsShares), { kind: "new" });
  assert.deepEqual(I.change(cur.opensPerShare, prev.opensPerShare), { kind: "new" }, "rate with nothing to divide by before");
  assert.equal(I.change(cur.giftCopies, prev.giftCopies), null, "none in either period shows no change line");
});

check("giftStats counts copies; mostCopiedGifts ranks them and guards the per-open rate", () => {
  const rows = [
    ["A", 40, 10, 6], ["B", 2, 0, 9], ["C", 0, 0, 3], ["D", 12, 1, 0], ["E", 3, 1, 6], ["(not set)", 0, 0, 50],
  ].flatMap(([name, o, c, k]) => [
    { eventName: "gift_open", name, eventCount: o }, { eventName: "gift_buy_click", name, eventCount: c }, { eventName: "gift_link_copy", name, eventCount: k },
  ]);
  const stats = I.giftStats(rows);
  assert.equal(stats.find((g) => g.name === "B").copies, 9);
  const top = I.mostCopiedGifts(stats);
  assert.deepEqual(top.map((g) => g.name), ["B", "A", "E", "C"], "most copied first, ties by opens; D was never copied; (not set) dropped");
  assert.equal(top.find((g) => g.name === "A").copiesPer100Opens, 15);
  assert.equal(top.find((g) => g.name === "E").copiesPer100Opens, 200, "copies can pass opens: gift page copies have no open");
  assert.equal(top.find((g) => g.name === "B").copiesPer100Opens, null, "under 3 opens");
  assert.equal(top.find((g) => g.name === "C").copiesPer100Opens, null, "copied from a gift page, never opened on results");
  assert.equal(I.mostCopiedGifts(stats, 2).length, 2);
  assert.deepEqual(I.mostCopiedGifts([]), []);
});

const answerRows = (list) => list.flatMap(([value, quizzes, shares]) => [
  { eventName: "quiz_complete", value, eventCount: quizzes }, { eventName: "gift_share", value, eventCount: shares },
]);

check("shareBreakdown: rates per 100 quizzes, n/a under 10 quizzes, (not set) left out", () => {
  const b = I.shareBreakdown([
    ...answerRows([["partner", 200, 16], ["friend", 100, 3], ["mentor", 6, 2], ["(not set)", 0, 40]]),
    { eventName: "gift_share", value: "coworker", eventCount: 1 }, // a reshare from a shared link: no quiz for it
  ]);
  assert.deepEqual(b.segments.map((s) => s.value), ["partner", "friend", "mentor", "coworker"], "most shares first");
  assert.equal(b.segments[0].per100, 8);
  assert.equal(b.segments[1].per100, 3);
  assert.equal(b.segments[2].per100, null, "6 quizzes is too few for a rate");
  assert.equal(b.segments[3].per100, null, "no quizzes at all");
  assert.equal(b.shares, 22);
  assert.equal(b.quizzes, 306);
  assert.equal(b.per100, (22 / 306) * 100);
});

check("shareBreakdown: no rows, and quizzes without shares", () => {
  assert.deepEqual(I.shareBreakdown([]), { segments: [], shares: 0, quizzes: 0, per100: null });
  const b = I.shareBreakdown(answerRows([["partner", 50, 0]]));
  assert.equal(b.per100, 0);
  assert.equal(b.segments[0].per100, 0);
});

check("takeaway (d): the recipient shared most often, against the average", () => {
  const b = I.shareBreakdown(answerRows([["partner", 200, 18], ["friend", 300, 6], ["parent", 300, 3], ["mentor", 4, 3]]));
  // partner 9 per 100; mentor (4 quizzes) gets no rate of its own but counts in the average, 30 / 804 = 3.7 per 100
  assert.equal(
    I.mostSharedRecipient(b),
    "People shopping for a partner shared their picks 2.4 times as often as average, 9.0 shares per 100 finished quizzes compared with 3.7 across all recipients.",
  );
  const self = I.shareBreakdown(answerRows([["self", 40, 8], ["friend", 300, 6], ["parent", 300, 6]]));
  assert.match(I.mostSharedRecipient(self), /^People shopping for themselves shared/);
});

check("takeaway (d): small numbers and close rates give no sentence", () => {
  assert.equal(I.mostSharedRecipient(null), null, "recipient not registered");
  assert.equal(I.mostSharedRecipient(I.shareBreakdown([])), null, "no data");
  assert.equal(I.mostSharedRecipient(I.shareBreakdown(answerRows([["partner", 40, 5], ["friend", 300, 3]]))), null, "8 shares in all is under 10");
  assert.equal(I.mostSharedRecipient(I.shareBreakdown(answerRows([["partner", 200, 20], ["friend", 9, 0]]))), null, "only one recipient has 10+ quizzes");
  assert.equal(I.mostSharedRecipient(I.shareBreakdown(answerRows([["partner", 200, 12], ["friend", 200, 9]]))), null, "6 vs 5.3 per 100 is not 1.5 times the average");
  assert.equal(I.mostSharedRecipient(I.shareBreakdown(answerRows([["partner", 200, 0], ["friend", 200, 0]]))), null, "no shares anywhere");
  assert.match(
    I.mostSharedRecipient(I.shareBreakdown(answerRows([["mentor", 12, 2], ["partner", 200, 18], ["friend", 300, 6]]))),
    /^People shopping for a partner/,
    "2 shares from 12 quizzes (16.7 per 100) is too few shares to win",
  );
  assert.equal(I.mostSharedRecipient(I.shareBreakdown(answerRows([["mentor", 15, 4], ["friend", 300, 6], ["parent", 300, 3]]))), null, "no recipient has 5 shares");
});

check("takeaways: the share sentence joins the list only when it qualifies", () => {
  const base = { days: 30, current: cur, previous: prev, funnel: steps(true, [1000, 280, 200, 195, 60]), sources: [src("google", 400, 40), src("producthunt.com", 200, 36)] };
  const shareRecipients = I.shareBreakdown(answerRows([["partner", 200, 18], ["friend", 300, 6], ["parent", 300, 3]]));
  const t = I.takeaways({ ...base, shareRecipients });
  assert.equal(t.length, 4);
  assert.match(t[3], /^People shopping for a partner/);
  assert.equal(I.takeaways({ ...base, shareRecipients: null }).length, 3);
});

/* ---------- the overview at the top of the tab ---------- */

check("clickPlaces: results, gift pages, posts, and the rest", () => {
  assert.deepEqual(I.clickPlaces([
    { page: "/results", count: 5 }, { page: "/results/", count: 1 }, { page: "/gift/r620", count: 9 }, { page: "/blog/a-post", count: 2 },
    { page: "/blog", count: 1 }, { page: "/", count: 3 }, { page: "/resultsy", count: 4 },
  ]), { results: 6, giftPages: 9, posts: 3, other: 7 });
});

check("shopWeeks: whole weeks ending yesterday, never a part week", () => {
  const days = [];
  for (let d = "20261201", i = 0; i < 20; i++, d = I.addDays(d, 1)) days.push({ date: d, resultsUsers: 1, resultsClicks: 2, storeClicks: 5 });
  const w = I.shopWeeks(days, "20261220"); // 20 days of data, today is the last: 19 finished days hold two whole weeks
  assert.deepEqual(w.map((x) => [x.start, x.end]), [["20261206", "20261212"], ["20261213", "20261219"]]);
  assert.deepEqual([w[1].people, w[1].resultsClicks, w[1].otherClicks], [7, 14, 21], "today is left out");
  assert.deepEqual(I.shopWeeks([], "20261220"), []);
});

const LANDINGS = [
  { page: "/", visits: 100, clicks: 10 }, { page: "/gift/r1", visits: 50, clicks: 30 }, { page: "/gift/r2", visits: 5, clicks: 2 }, { page: "/gift/r3", visits: 4, clicks: 0 },
  { page: "/blog/good", visits: 30, clicks: 8 }, { page: "/blog/lucky", visits: 3, clicks: 7 }, { page: "/blog/quiet", visits: 25, clicks: 0 }, { page: "/blog/small", visits: 19, clicks: 0 }, { page: "/blog/gone", visits: 60, clicks: 0 },
  { page: "/brands", visits: 40, clicks: 0 }, { page: "/gift-swap", visits: 7, clicks: 0 },
];
const TITLES = { good: "Good post", quiet: "Quiet post", small: "Small post", lucky: "Lucky post" };

check("landingGroups: a gift page with a big share of clicks stands alone, the rest are grouped", () => {
  const g = I.landingGroups(LANDINGS, { r1: "Big Gift" });
  assert.deepEqual(g.find((x) => x.key === "r1"), { key: "r1", label: "Big Gift (gift page)", visits: 50, clicks: 30, href: "/gift/r1" });
  assert.deepEqual([g.find((x) => x.key === "gifts").visits, g.find((x) => x.key === "gifts").clicks], [9, 2]);
  assert.equal(g.find((x) => x.key === "posts").visits, 137);
  assert.equal(g.reduce((a, x) => a + x.visits, 0), LANDINGS.reduce((a, x) => a + x.visits, 0), "no visit is lost or counted twice");
  assert.ok(!I.landingGroups([{ page: "/gift/r1", visits: 5, clicks: 0 }], {}).some((x) => x.key === "r1"), "no clicks anywhere, so nothing stands out");
});

check("postRows: only posts that are on the site, busiest first", () => {
  assert.deepEqual(I.postRows(LANDINGS, TITLES).map((p) => p.slug), ["good", "quiet", "small", "lucky"]);
});

const CLICKED = I.clickedGifts([
  { name: "Both", clicks: 6 }, { name: "Big Gift", clicks: 30 }, { name: "Brand Only", clicks: 3 }, { name: "Retired", clicks: 1 }, { name: "Only opened", clicks: 0 },
  { name: "(not set)", clicks: 50 },
], [{ id: "r1", name: "Big Gift", hasAmazon: false }, { id: "r2", name: "Both", hasAmazon: true }, { id: "r4", name: "Brand Only", hasAmazon: false }]);

check("clickedGifts: most clicked first, with whether each could earn", () => {
  assert.deepEqual(CLICKED.map((g) => [g.name, g.id, g.clicks, g.hasAmazon]), [["Big Gift", "r1", 30, false], ["Both", "r2", 6, true], ["Brand Only", "r4", 3, false], ["Retired", null, 1, null]]);
});

const BRAND = I.brandClicks([
  { name: "Video", destination: "brand", clicks: 3 }, { name: "Plush", destination: "brand", clicks: 2 }, { name: "Plush", destination: "amazon", clicks: 9 },
  { name: "Bowl", destination: "brand", clicks: 1 }, { name: "Skydiving", destination: "brand", clicks: 2 }, { name: "Claude", destination: "brand", clicks: 30 },
  { name: "Gone", destination: "brand", clicks: 4 }, { name: "Grinder", destination: "brand", clicks: 1 }, { name: "Quilt", destination: "brand", clicks: 1 },
], [
  { id: "r1", name: "Video", host: "cameo.com" }, { id: "r2", name: "Plush", host: "crateandbarrel.com" }, { id: "r3", name: "Bowl", host: "crateandbarrel.com" },
  { id: "r4", name: "Skydiving", host: "iflyworld.com" }, { id: "r5", name: "Claude", host: "claude.ai" }, { id: "r6", name: "Grinder", host: "vsslgear.com" },
  { id: "r7", name: "Quilt", host: "potterybarnkids.com" },
]);

check("brandClicks: by the store a gift links to, without Amazon, and nothing lost", () => {
  assert.deepEqual(BRAND.stores.slice(0, 2).map((s) => [s.host, s.clicks]), [["claude.ai", 30], ["cameo.com", 3]]);
  const crate = BRAND.stores.find((s) => s.host === "crateandbarrel.com");
  assert.deepEqual([crate.clicks, crate.gifts.map((g) => g.name)], [3, ["Plush", "Bowl"]]);
  assert.equal(BRAND.unknown, 4);
  assert.equal(BRAND.stores.reduce((a, s) => a + s.clicks, BRAND.unknown), 44);
});

check("partnerGroups: Impact stores together with another way in, then the rest", () => {
  const g = P.partnerGroups(BRAND);
  assert.deepEqual(g.map((x) => [x.key, x.clicks]), [["impact", 7], ["other", 2], ["none", 30], ["unchecked", 1]]);
  assert.deepEqual(g[0].rows.map((r) => r.name), ["Cameo", "Crate & Barrel", "Pottery Barn"]);
  assert.equal(g[0].rows[1].note, "Try Sovrn or Skimlinks");
  assert.equal(g[3].rows[0].name, "vsslgear.com");
  assert.equal(P.partnerStore("us.jellycat.com").name, "Jellycat");
  assert.equal(P.partnerStore("notcameo.com"), undefined);
  assert.equal(new Set(P.PARTNER_STORES.flatMap((s) => s.hosts)).size, P.PARTNER_STORES.flatMap((s) => s.hosts).length, "no store twice");
});

const overview = (o = {}) => ({
  people: { current: 200, previous: 100 }, places: { current: { results: 10, giftPages: 38, posts: 2, other: 0 }, previous: { results: 20, giftPages: 5, posts: 0, other: 0 } },
  amazon: { current: 4, previous: 9 }, weeks: [], channels: [], landings: [], posts: I.postRows(LANDINGS, TITLES), clicked: CLICKED, brandClicks: null, relatedOpens: 1, requests: 6, ...o,
});

check("nextSteps: each rule speaks up with its numbers, in order", () => {
  const s = I.nextSteps(overview(), 30);
  assert.deepEqual(s.map((x) => x.key), ["results-rate", "big-non-earner", "quiet-posts", "no-amazon", "requests"]);
  assert.match(s[0].why, /5\.0 store clicks, down from 20/);
  assert.match(s[1].why, /30 of 50 store clicks \(60%\)/);
  assert.match(s[1].why, /1 time\./);
  assert.match(s[2].why, /“Quiet post” \(25 visits\)\. For comparison, “Good post” got 8 store clicks from 30 visits\./);
  assert.match(s[3].why, /^It got 3 store clicks that can't pay: Brand Only\.$/, "the big one, gifts with Amazon, and retired gifts are left out");
});

check("nextSteps: thin data and good news say nothing", () => {
  assert.ok(!I.nextSteps(overview({ people: { current: 200, previous: 40 } }), 30).some((x) => x.key === "results-rate"), "under 50 people before");
  assert.ok(!I.nextSteps(overview({ people: { current: 60, previous: 100 } }), 30).some((x) => x.key === "results-rate"), "16.7 vs 20 is within a quarter");
  assert.deepEqual(I.nextSteps(overview({ people: { current: 0, previous: 0 }, clicked: null, posts: [], requests: 4 }), 7), []);
});

check("headline: says which way shoppers and their clicks went, and what can earn", () => {
  const h = (people, results, extra = {}) => I.headline(overview({
    people: { current: people, previous: 100 }, places: { current: { results, giftPages: 0, posts: 0, other: 0 }, previous: { results: 20, giftPages: 0, posts: 0, other: 0 } }, amazon: null, ...extra,
  }), 30);
  assert.equal(h(200, 10), "More people saw gift results than in the 30 days before, but they clicked through to stores less often.");
  assert.equal(h(200, 60), "More people saw gift results than in the 30 days before, and they clicked through to stores more often.");
  assert.equal(h(50, 20), "Fewer people saw gift results than in the 30 days before, but they clicked through to stores more often.");
  assert.equal(h(100, 20), "About as many people saw gift results as in the 30 days before, and they clicked through to stores about as often.");
  assert.match(h(200, 10, { amazon: { current: 2, previous: 0 } }), / 20% of store clicks went to Amazon, the only ones that can earn a commission\.$/);
  assert.equal(I.headline(overview({ people: { current: 0, previous: 9 } }), 7), "Nobody saw results in this period.");
});

/* ---------- the worker's GA requests (workers-site/analytics.js) ---------- */

// Runs /api/analytics against a stand-in for Google that records every report
// request and can refuse some of them.
const workerOut = path.join(path.dirname(out), "analytics.mjs");
await build({ entryPoints: [path.join(root, "workers-site/analytics.js")], bundle: true, format: "esm", platform: "node", outfile: workerOut, logLevel: "error" });
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
globalThis.GA_SERVICE_ACCOUNT = JSON.stringify({ client_email: "test@example.com", private_key: privateKey });
globalThis.GA_PROPERTY_ID = "1";
const W = await import(workerOut);
const hasBotFilter = (req) => JSON.stringify(req.dimensionFilter).includes('"landingPage"');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

async function runWorker(refuse = () => null) {
  const kv = {};
  globalThis.GIFTS_CACHE = {
    get: async (k, opts) => (kv[k] == null ? null : opts === "json" ? JSON.parse(kv[k]) : kv[k]),
    put: async (k, v) => { kv[k] = v; },
  };
  const batches = [];
  const funnels = [];
  let inFlight = 0;
  let peak = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("script.google.com")) return json({ ok: true });
    if (u.includes("oauth2")) return json({ access_token: "t", expires_in: 3600 });
    if (u.includes("/metadata")) return json({ dimensions: ["gift_name", "source", "destination", "method", "recipient"].map((d) => ({ apiName: `customEvent:${d}` })) });
    if (u.includes("runFunnelReport")) {
      funnels.push(JSON.parse(init.body));
      return json({ funnelTable: { rows: [{ dimensionValues: [{ value: "1. Visited" }], metricValues: [{ value: "7" }] }] } });
    }
    if (u.includes(":batchRunReports")) {
      const { requests } = JSON.parse(init.body);
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      const no = refuse(requests, batches.length);
      batches.push(requests);
      if (no) return json({ error: { message: no.message } }, no.status);
      return json({ reports: requests.map((req) => ({
        dimensionHeaders: [], metricHeaders: req.metrics, rows: req.dimensions ? [] : [{ dimensionValues: [], metricValues: req.metrics.map(() => ({ value: hasBotFilter(req) ? "80" : "100" })) }],
      })) });
    }
    return json({ timeZone: "America/New_York" });
  };
  try {
    const request = new Request("https://giftpicker.io/api/analytics?days=30&fresh=1", { headers: { "x-review-secret": "test" } });
    const res = await W.serveAnalytics(request, new URL(request.url));
    return { body: await res.json(), requests: batches.flat(), batches, funnels, peak };
  } finally {
    globalThis.fetch = realFetch;
  }
}
const eventNames = (req) => JSON.stringify(req.dimensionFilter).includes('"eventName"');

const normal = await runWorker();
check("bot filter: only the visitor and visit reports carry it", () => {
  assert.equal(normal.body.ok, true, normal.body.detail);
  const filtered = normal.requests.filter(hasBotFilter);
  const shape = (r) => [(r.dimensions || []).map((d) => d.name).join("+") || "total", r.metrics.map((m) => m.name).join("+")].join(": ");
  assert.deepEqual(filtered.map(shape).sort(), [
    "date: activeUsers", "deviceCategory: sessions", "landingPage: sessions", "newVsReturning: activeUsers", "sessionDefaultChannelGroup: sessions",
    "sessionSource: sessions+engagedSessions", "total: activeUsers+sessions", "total: sessions",
  ]);
  assert.ok(!filtered.some(eventNames), "never on quizzes, opens, or store clicks");
  assert.ok(!normal.funnels.some(hasBotFilter), "the funnel already starts from page views");
  assert.equal(normal.body.botsFiltered, true);
  assert.equal(normal.body.kpis.current.visitors, 80);
});

check("funnel: every step is a page view or an event, never a page path, which GA refuses", () => {
  const steps = normal.funnels[0].funnel.steps;
  assert.deepEqual(steps.map((s) => s.name), ["Visited", "Started the quiz", "Finished the quiz", "Saw results", "Clicked to a store"]);
  assert.ok(!JSON.stringify(steps).includes("pagePath"));
});

check("overview: an account with no clicks yet still gets every section", () => {
  const o = normal.body.overview;
  assert.deepEqual(o.places.current, { results: 0, giftPages: 0, posts: 0, other: 0 });
  assert.deepEqual([o.landings, o.posts, o.channels, o.clicked, o.amazon], [[], [], [], [], { current: 0, previous: 0 }]);
  assert.equal(o.weeks.length, 8);
});

check("bot filter: internal flags never reach Google", () => {
  for (const req of normal.requests) assert.ok(!("visits" in req) && !("allHosts" in req));
});

check("reports run at most two batches at a time", () => assert.ok(normal.peak <= 2, `peak ${normal.peak}`));

const refused = await runWorker((reqs) => (reqs.some(hasBotFilter) ? { status: 400, message: "landingPage is not compatible" } : null));
check("bot filter: when GA rejects it, visitors come back unfiltered and the page says so", () => {
  assert.equal(refused.body.ok, true, refused.body.detail);
  assert.equal(refused.body.botsFiltered, false);
  assert.equal(refused.body.kpis.current.visitors, 100);
});

const noOverview = await runWorker((reqs) => (reqs.some((r) => (r.dimensions || []).some((d) => d.name === "landingPage")) ? { status: 400, message: "landingPage is odd today" } : null));
check("overview: if GA refuses one of its reports, the rest of the tab still loads", () => {
  assert.equal(noOverview.body.ok, true, noOverview.body.detail);
  assert.equal(noOverview.body.overview, null);
  assert.match(noOverview.body.overviewError, /odd today/);
  assert.equal(noOverview.body.kpis.current.visitors, 80, "visitors keep their bot filter");
});

const busy = await runWorker((_, n) => (n === 0 ? { status: 429, message: "Exhausted concurrent requests quota. Please wait." } : null));
check("a busy answer from GA is retried with the filter still on", () => {
  assert.equal(busy.body.ok, true, busy.body.detail);
  assert.equal(busy.body.botsFiltered, true);
});

const down = await runWorker(() => ({ status: 429, message: "Exhausted property tokens per day." }));
check("a used-up daily quota is an error, not a silent drop of the filter", () => {
  assert.equal(down.body.ok, false);
  assert.match(down.body.detail, /tokens per day/);
});

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
