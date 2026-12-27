/**
 * /api/analytics: the numbers behind the Analytics tab in /review.
 *
 * Reads the Google Analytics 4 data the site collects through track() in
 * src/data/analytics.ts. A Google service account with Viewer access to the GA4 property
 * signs in from the worker; its JSON key lives in the GA_SERVICE_ACCOUNT
 * secret, set by Dalia with `npx wrangler secret put GA_SERVICE_ACCOUNT`.
 *
 * Access uses the same password as /review. The worker never stores it: it
 * asks the Apps Script to check it (the review "ping"), then remembers only a
 * SHA-256 hash of an accepted password for 10 minutes. Wrong passwords are
 * counted per IP in KV; after 10 in 15 minutes the endpoint refuses every
 * check (429) before asking the Apps Script, which keeps its own lockout.
 *
 * The pure math (KPI changes, takeaways, before/after windows around the site
 * changes in src/data/changes.ts) lives in src/data/insights.ts; wrangler's
 * bundler compiles those TypeScript imports.
 */

import { APPS_SCRIPT_URL, GIFT_PATH, GIFTS_KEY } from "./config.js";
import { CHANGES } from "../src/data/changes.ts";
import { POSTS } from "../src/data/posts.ts";
import {
  addDays, beforeAfter, brandClicks, clickedGifts, clickPlaces, fallbackFunnel, fillDays, giftStats, kpis, landingGroups, lowClickGifts, mostCopiedGifts,
  mostOpenedGifts, placeOf, postRows, rarelyTappedGifts, shareBreakdown, shareTotals, shopWeeks, takeaways, todayIn,
} from "../src/data/insights.ts";

const MEASUREMENT_ID = "G-4TNQSM74DH";
const DATA_API = "https://analyticsdata.googleapis.com";
const ADMIN_API = "https://analyticsadmin.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const AUTH_TTL_S = 10 * 60;
const MAX_FAILS = 10;
const FAIL_WINDOW_S = 15 * 60;
const REPORT_TTL_S = 10 * 60;
const ALLOWED_DAYS = [7, 30, 90];

// Event parameters the dashboard breaks down by. GA4 only reports a parameter
// once it is registered as an event-scoped custom dimension, from that day on.
const CUSTOM_DIMS = [
  "destination", "gift_name", "step_index", "question_id", "recipient", "interest", "results_band", "occasion", "method", "share_type",
  "source",
];
// gift_open sources that are a tap on a results card (modal_nav is browsing with the modal's arrows).
const CARD_SOURCES = ["top_pick", "grid"];

const SERIES_DAYS = 90;
const DAILY_EVENTS = ["quiz_start", "quiz_step_view", "quiz_complete", "gift_open", "gift_buy_click"];
const COUNT_EVENTS = [
  "quiz_start", "quiz_step_view", "quiz_complete", "gift_open", "gift_buy_click", "results_load_more",
  "results_refine", "gift_save", "gift_share", "request_more", "gift_link_copy", "share_open",
  "saved_open", "saved_email_sent", "gift_swap_click", "gift_related_open",
];
// GiftSwapper's events (its app reports into this property), counted across both hosts.
const SWAP_EVENTS = ["gift_swap_notify", "gift_swap_paid", "gift_swap_upgrade", "gift_swap_look", "gift_swap_egg"];
// GiftSwapper pages worth counting: the info page (on both hosts), starting a swap, and joining.
const SWAP_PAGES = ["/gift-swap", "/new", "/join", "/swaps/[id]/quiz", "/swaps/[id]/reveal"];
// Session source the saved-list email's links carry (utm_source in workers-site/index.js).
const EMAIL_SOURCE = "saved_list_email";

let tokenCache = null; // { token, exp } for this isolate

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" };
const respond = (body, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: JSON_HEADERS });

// Password check outcomes and the HTTP status each one answers with.
const AUTH_STATUS = { wrong_password: 401, locked: 429, auth_unavailable: 503 };

export async function serveAnalytics(request, url) {
  if (request.method !== "GET") return respond({ ok: false, error: "method" }, 405);
  const auth = await checkReviewSecret(request);
  if (auth !== "ok") return respond({ ok: false, error: auth }, AUTH_STATUS[auth]);
  if (typeof GA_SERVICE_ACCOUNT === "undefined" || !GA_SERVICE_ACCOUNT) {
    return respond({ ok: false, error: "not_configured" });
  }

  const days = ALLOWED_DAYS.includes(Number(url.searchParams.get("days"))) ? Number(url.searchParams.get("days")) : 30;
  const fresh = url.searchParams.get("fresh") === "1";
  const cacheKey = `analytics:v8:${days}`;
  if (!fresh) {
    const cached = await GIFTS_CACHE.get(cacheKey);
    if (cached) return respond(cached);
  }

  try {
    const body = JSON.stringify({ ok: true, ...(await buildReport(days, fresh)) });
    await GIFTS_CACHE.put(cacheKey, body, { expirationTtl: REPORT_TTL_S });
    return respond(body);
  } catch (err) {
    return respond({ ok: false, error: "ga_error", detail: String((err && err.message) || err).slice(0, 300) });
  }
}

/* ---------------- access ---------------- */

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** "ok", "wrong_password", "locked", or "auth_unavailable" (the Apps Script could not answer). */
async function checkReviewSecret(request) {
  const failKey = `review-fail:${request.headers.get("cf-connecting-ip") || "unknown"}`;
  const fails = Number(await GIFTS_CACHE.get(failKey)) || 0;
  if (fails >= MAX_FAILS) return "locked";
  const secret = request.headers.get("x-review-secret") || "";
  if (!secret) return "wrong_password";

  const okKey = `review-ok:${await sha256Hex(secret)}`;
  if (await GIFTS_CACHE.get(okKey)) return "ok";
  // Apps Script's redirect sometimes answers with an HTML 404 although the
  // script ran, so retry a few times before giving up.
  for (let i = 0; i < 3; i++) {
    let out = null;
    try {
      const res = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        body: JSON.stringify({ type: "review", secret, action: "ping" }),
        redirect: "follow",
      });
      out = await res.json();
    } catch {
      continue; // not JSON (the HTML 404) or a network error: try again
    }
    if (out && out.ok === true) {
      await GIFTS_CACHE.put(okKey, "1", { expirationTtl: AUTH_TTL_S });
      return "ok";
    }
    if (out && out.error === "locked") return "locked";
    if (out && out.error === "unauthorized") {
      await GIFTS_CACHE.put(failKey, String(fails + 1), { expirationTtl: FAIL_WINDOW_S });
      return "wrong_password";
    }
    return "auth_unavailable"; // not_configured or an answer we don't know
  }
  return "auth_unavailable";
}

/* ---------------- Google auth ---------------- */

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function googleToken() {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.exp - 60 > now) return tokenCache.token;
  const sa = JSON.parse(GA_SERVICE_ACCOUNT);
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${header}.${claims}`)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${header}.${claims}.${b64url(sig)}`,
  });
  const out = await res.json();
  if (!out.access_token) throw new Error(`Google sign-in failed: ${out.error_description || out.error || res.status}`);
  tokenCache = { token: out.access_token, exp: now + (out.expires_in || 3600) };
  return tokenCache.token;
}

// GA answers a property's 11th simultaneous request with "Exhausted concurrent
// requests"; a short wait clears it. Other quota errors (hourly, daily) don't.
const BUSY_WAITS_MS = [500, 1500, 3000];
const isBusy = (status, message) => status === 429 && /concurrent/i.test(message);

async function gaFetch(path, body, base = DATA_API) {
  const token = await googleToken();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}${path}`, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const out = await res.json();
    if (res.ok) return out;
    const message = out.error ? out.error.message : `HTTP ${res.status} on ${path}`;
    if (isBusy(res.status, message) && attempt < BUSY_WAITS_MS.length) {
      await new Promise((r) => setTimeout(r, BUSY_WAITS_MS[attempt]));
      continue;
    }
    throw Object.assign(new Error(message), { status: res.status });
  }
}

/** The numeric GA4 property behind the site's measurement ID, found once and kept in KV. */
async function propertyId() {
  if (typeof GA_PROPERTY_ID !== "undefined" && GA_PROPERTY_ID) return String(GA_PROPERTY_ID);
  const cached = await GIFTS_CACHE.get("analytics:property");
  if (cached) return cached;
  const summaries = await gaFetch("/accountSummaries?pageSize=200", null, ADMIN_API);
  for (const acct of summaries.accountSummaries || []) {
    for (const p of acct.propertySummaries || []) {
      const id = p.property.split("/")[1];
      const streams = await gaFetch(`/properties/${id}/dataStreams`, null, ADMIN_API);
      if ((streams.dataStreams || []).some((s) => s.webStreamData && s.webStreamData.measurementId === MEASUREMENT_ID)) {
        await GIFTS_CACHE.put("analytics:property", id);
        return id;
      }
    }
  }
  throw new Error(`No GA4 property with stream ${MEASUREMENT_ID} is shared with the service account`);
}

/* ---------------- reports ---------------- */

const num = (v) => Number(v || 0);
const inList = (field, values) => ({ filter: { fieldName: field, inListFilter: { values } } });
const eq = (field, value) => ({ filter: { fieldName: field, stringFilter: { value } } });
const begins = (field, value) => ({ filter: { fieldName: field, stringFilter: { matchType: "BEGINS_WITH", value } } });
const notSet = (v) => v && v !== "(not set)";

/**
 * Countries left out of every report. GA cannot drop past traffic by
 * country, so the dashboard does: Seychelles visits are bots (Dalia 10/17/26).
 */
const EXCLUDED_COUNTRIES = ["Seychelles"];
const keepCountries = { notExpression: inList("country", EXCLUDED_COUNTRIES) };
/**
 * GiftSwapper's app (swap.giftpicker.io) reports into this property too. Its
 * visits stay out of GiftPicker's numbers; only the GiftSwapper section
 * (requests marked allHosts) sees them. giftpicker.io/gift-swap counts as a
 * GiftPicker page.
 */
const SWAP_HOST = "swap.giftpicker.io";
const keepGiftPicker = { notExpression: eq("hostName", SWAP_HOST) };
/**
 * Bots that open the site without loading a page: GA starts a session but never
 * gets a page view, so the session has no landing page ("(not set)" or empty).
 * They were about a fifth of sessions in the 28 days to 12/21/26.
 *
 * Only reports that count visitors or visits ask for this (requests marked
 * `visits`). Reports that count something a person did (quizzes, opens, store
 * clicks) never do: someone who comes back to a tab left open starts a session
 * with no landing page too, and what they do there is real.
 */
const keepPageVisits = begins("landingPage", "/");
/**
 * A report or funnel request with the country (and, unless allHosts, GiftSwapper
 * app) exclusions added, plus the bot filter on `visits` reports.
 */
const withExclusions = ({ allHosts, visits, ...req }, botFilter = true) => {
  const keep = [keepCountries];
  if (!allHosts) keep.push(keepGiftPicker);
  if (visits && botFilter) keep.push(keepPageVisits);
  return { ...req, dimensionFilter: { andGroup: { expressions: req.dimensionFilter ? [req.dimensionFilter, ...keep] : keep } } };
};

/** Report rows as objects keyed by the response's own header names (a second date range adds a dateRange column). */
function rows(report) {
  const dims = ((report && report.dimensionHeaders) || []).map((h) => h.name);
  const mets = ((report && report.metricHeaders) || []).map((h) => h.name);
  return ((report && report.rows) || []).map((r) => {
    const o = {};
    dims.forEach((d, i) => { o[d] = r.dimensionValues[i].value; });
    mets.forEach((m, i) => { o[m] = num(r.metricValues[i].value); });
    return o;
  });
}

/** Rows of a two-range report, split into the current and previous periods. */
function byRange(list) {
  if (!list.some((r) => "dateRange" in r)) return { current: list, previous: [] };
  const strip = (r) => {
    const o = { ...r };
    delete o.dateRange;
    return o;
  };
  return {
    current: list.filter((r) => r.dateRange === "current").map(strip),
    previous: list.filter((r) => r.dateRange === "previous").map(strip),
  };
}

function periodData(totalRows, eventRows, resultRows, places) {
  return {
    totals: totalRows[0] || {},
    events: Object.fromEntries(eventRows.map((r) => [r.eventName, { eventCount: r.eventCount, totalUsers: r.totalUsers }])),
    results: resultRows.reduce((a, r) => ({
      ...a, views: a.views + r.screenPageViews, seconds: a.seconds + r.userEngagementDuration, users: a.users + r.activeUsers,
    }), { views: 0, seconds: 0, users: 0, clicks: places.results }),
  };
}

/**
 * Runs named report requests, five per batchRunReports call (the API's limit),
 * two calls at a time so the page's reports stay under GA's limit on
 * simultaneous requests. If GA rejects a batch that carries the bot filter, that
 * batch runs again without it: the dashboard then shows unfiltered visitors
 * instead of an error, and says so (botsFiltered false).
 */
const PARALLEL_BATCHES = 2;
async function runReports(id, named) {
  const keys = Object.keys(named);
  const chunks = [];
  for (let i = 0; i < keys.length; i += 5) chunks.push(keys.slice(i, i + 5));
  const reports = {};
  let botsFiltered = true;
  const run = (ks, botFilter) =>
    gaFetch(`/v1beta/properties/${id}:batchRunReports`, { requests: ks.map((k) => withExclusions(named[k], botFilter)) });
  const runChunk = async (ks) => {
    let out;
    try {
      out = await run(ks, true);
    } catch (err) {
      if (err.status !== 400 || !ks.some((k) => named[k].visits)) throw err;
      out = await run(ks, false);
      botsFiltered = false;
    }
    ks.forEach((k, i) => { reports[k] = (out.reports || [])[i]; });
  };
  const next = async () => {
    while (chunks.length) await runChunk(chunks.shift());
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, next));
  return { reports, botsFiltered };
}

/** The GA property's time zone, so "today" here matches GA's "today". Kept in KV for a week. */
async function propertyTimeZone(id) {
  const key = `analytics:tz:${id}`;
  const cached = await GIFTS_CACHE.get(key);
  if (cached) return cached;
  try {
    const p = await gaFetch(`/properties/${id}`, null, ADMIN_API);
    if (p.timeZone) {
      await GIFTS_CACHE.put(key, p.timeZone, { expirationTtl: 7 * 24 * 60 * 60 });
      return p.timeZone;
    }
  } catch {
    // fall back to UTC below
  }
  return "UTC";
}

/**
 * Day-by-day numbers for the last 90 days, fetched once and shared by every
 * range (KV, 10 minutes). The before/after windows around site changes and
 * the day-by-day chart both read from it.
 */
async function dailySeries(id, fresh) {
  const key = "analytics:v4:daily";
  if (!fresh) {
    const cached = await GIFTS_CACHE.get(key, "json");
    if (cached) return cached;
  }
  const today = todayIn(await propertyTimeZone(id));
  const start = addDays(today, -(SERIES_DAYS - 1));
  const dateRanges = [{ startDate: `${SERIES_DAYS - 1}daysAgo`, endDate: "today" }];
  const { reports: r, botsFiltered } = await runReports(id, {
    visits: { visits: true, dateRanges, dimensions: [{ name: "date" }], metrics: [{ name: "activeUsers" }] },
    events: { dateRanges, dimensions: [{ name: "date" }, { name: "eventName" }], metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
      dimensionFilter: inList("eventName", DAILY_EVENTS) },
    results: { dateRanges, dimensions: [{ name: "date" }], metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
      dimensionFilter: begins("pagePath", "/results") },
    clickPages: { dateRanges, dimensions: [{ name: "date" }, { name: "pagePath" }], metrics: [{ name: "eventCount" }],
      dimensionFilter: eq("eventName", "gift_buy_click"), limit: 20000 },
  });
  const days = {};
  const day = (d) => (days[d] = days[d] || {
    date: d, visitors: 0, quizStarters: 0, quizFinishers: 0, quizzes: 0, opens: 0, storeClicks: 0, resultsViews: 0, resultsUsers: 0, resultsClicks: 0,
  });
  for (const v of rows(r.visits)) day(v.date).visitors = v.activeUsers;
  for (const v of rows(r.results)) Object.assign(day(v.date), { resultsViews: v.screenPageViews, resultsUsers: v.activeUsers });
  for (const v of rows(r.clickPages)) if (placeOf(v.pagePath) === "results") day(v.date).resultsClicks += v.eventCount;
  for (const v of rows(r.events)) {
    const d = day(v.date);
    if (v.eventName === "quiz_start" || v.eventName === "quiz_step_view") d.quizStarters = Math.max(d.quizStarters, v.totalUsers);
    if (v.eventName === "quiz_complete") Object.assign(d, { quizFinishers: v.totalUsers, quizzes: v.eventCount });
    if (v.eventName === "gift_open") d.opens = v.eventCount;
    if (v.eventName === "gift_buy_click") d.storeClicks = v.eventCount;
  }
  const series = { start, today, botsFiltered, rows: fillDays(Object.values(days), start, today) };
  await GIFTS_CACHE.put(key, JSON.stringify(series), { expirationTtl: REPORT_TTL_S });
  return series;
}

async function buildReport(days, fresh) {
  const id = await propertyId();
  const range = { startDate: `${days - 1}daysAgo`, endDate: "today" };
  const current = [{ ...range, name: "current" }];
  // The previous period of the same length, for the change on each KPI tile.
  const both = [...current, { startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo`, name: "previous" }];

  const meta = await gaFetch(`/v1beta/properties/${id}/metadata`);
  const registered = new Set((meta.dimensions || []).map((d) => d.apiName));
  const has = (p) => registered.has(`customEvent:${p}`);
  const missingDims = CUSTOM_DIMS.filter((p) => !has(p));

  const buyClicks = eq("eventName", "gift_buy_click");
  const named = {
    totals: { visits: true, dateRanges: both, metrics: [{ name: "activeUsers" }, { name: "sessions" }] },
    events: { dateRanges: both, dimensions: [{ name: "eventName" }], metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
      dimensionFilter: inList("eventName", COUNT_EVENTS) },
    results: { dateRanges: both, dimensions: [{ name: "pagePath" }], metrics: [{ name: "screenPageViews" }, { name: "userEngagementDuration" }, { name: "activeUsers" }],
      dimensionFilter: begins("pagePath", "/results") },
    sources: { visits: true, dateRanges: current, dimensions: [{ name: "sessionSource" }], metrics: [{ name: "sessions" }, { name: "engagedSessions" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 10 },
    sourceClicks: { dateRanges: current, dimensions: [{ name: "sessionSource" }], metrics: [{ name: "eventCount" }], dimensionFilter: buyClicks },
    // The top-10 sources table can leave the email out, so its visits get their own report.
    emailVisits: { visits: true, dateRanges: current, metrics: [{ name: "sessions" }], dimensionFilter: eq("sessionSource", EMAIL_SOURCE) },
    devices: { visits: true, dateRanges: current, dimensions: [{ name: "deviceCategory" }], metrics: [{ name: "sessions" }] },
    deviceClicks: { dateRanges: current, dimensions: [{ name: "deviceCategory" }], metrics: [{ name: "eventCount" }], dimensionFilter: buyClicks },
    clickPages: { dateRanges: both, dimensions: [{ name: "pagePath" }], metrics: [{ name: "eventCount" }], dimensionFilter: buyClicks, limit: 5000 },
    newVsReturning: { visits: true, dateRanges: current, dimensions: [{ name: "newVsReturning" }], metrics: [{ name: "activeUsers" }] },
  };
  // For the overview: visits by channel and by the page they began on, with the
  // store clicks made in them. They run on their own, so if GA refuses one the
  // rest of the tab still loads.
  const forOverview = {
    channels: { visits: true, dateRanges: current, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }] },
    channelClicks: { dateRanges: current, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "eventCount" }], dimensionFilter: buyClicks },
    landings: { visits: true, dateRanges: current, dimensions: [{ name: "landingPage" }], metrics: [{ name: "sessions" }], limit: 5000 },
    landingClicks: { dateRanges: current, dimensions: [{ name: "landingPage" }], metrics: [{ name: "eventCount" }], dimensionFilter: buyClicks, limit: 5000 },
  };
  const byEvent = (param, eventName, extra = {}) => ({
    dateRanges: current, dimensions: [{ name: `customEvent:${param}` }], metrics: [{ name: "eventCount" }],
    dimensionFilter: eq("eventName", eventName), orderBys: [{ metric: { metricName: "eventCount" }, desc: true }], ...extra,
  });
  if (has("destination")) named.destinations = byEvent("destination", "gift_buy_click", { dateRanges: both });
  if (has("gift_name")) {
    named.gifts = { dateRanges: current, dimensions: [{ name: "eventName" }, { name: "customEvent:gift_name" }], metrics: [{ name: "eventCount" }],
      dimensionFilter: inList("eventName", ["gift_open", "gift_buy_click", "gift_link_copy", "gift_impression"]),
      orderBys: [{ metric: { metricName: "eventCount" }, desc: true }], limit: 5000 };
    if (has("destination")) {
      named.brandClicks = { dateRanges: current, dimensions: [{ name: "customEvent:gift_name" }, { name: "customEvent:destination" }], metrics: [{ name: "eventCount" }],
        dimensionFilter: { andGroup: { expressions: [buyClicks, eq("customEvent:destination", "brand")] } }, limit: 5000 };
    }
    if (has("source")) {
      named.giftTaps = { dateRanges: current, dimensions: [{ name: "customEvent:gift_name" }], metrics: [{ name: "eventCount" }],
        dimensionFilter: { andGroup: { expressions: [eq("eventName", "gift_open"), inList("customEvent:source", CARD_SOURCES)] } }, limit: 5000 };
    }
    named.giftPages = { dateRanges: current, dimensions: [{ name: "pagePath" }], metrics: [{ name: "screenPageViews" }],
      dimensionFilter: begins("pagePath", "/gift/"), limit: 5000 };
  }
  if (has("step_index")) {
    named.quizSteps = { dateRanges: current, dimensions: [{ name: "customEvent:step_index" }], metrics: [{ name: "totalUsers" }],
      dimensionFilter: eq("eventName", "quiz_step_view") };
  }
  // Finished quizzes and results shares by an answer, for the share rate. Once
  // method is registered, shares that failed to copy are left out.
  const quizzesAndShares = inList("eventName", ["quiz_complete", "gift_share"]);
  const byAnswer = (param) => ({
    dateRanges: current, dimensions: [{ name: "eventName" }, { name: `customEvent:${param}` }], metrics: [{ name: "eventCount" }],
    dimensionFilter: has("method")
      ? { andGroup: { expressions: [quizzesAndShares, { notExpression: eq("customEvent:method", "failed") }] } }
      : quizzesAndShares,
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  });
  named.swapEvents = { dateRanges: current, dimensions: [{ name: "eventName" }], metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
    dimensionFilter: inList("eventName", SWAP_EVENTS), allHosts: true };
  named.swapPages = { dateRanges: current, dimensions: [{ name: "pagePath" }, { name: "hostName" }], metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
    dimensionFilter: inList("pagePath", SWAP_PAGES), allHosts: true };
  if (has("recipient")) named.recipients = byAnswer("recipient");
  if (has("occasion")) named.occasions = byAnswer("occasion");
  // Both periods, for the change on the share tiles.
  if (has("method")) named.shareMethods = byEvent("method", "gift_share", { dateRanges: both });
  if (has("share_type")) named.shareOpens = byEvent("share_type", "share_open", { dateRanges: both });
  if (has("interest")) named.interests = byEvent("interest", "quiz_interest");
  if (has("results_band")) named.resultsBands = byEvent("results_band", "results_view");

  // The daily series waits its turn, so at most two batches and the funnel are with GA at once.
  const [{ reports: r, botsFiltered }, funnel, catalog] = await Promise.all([runReports(id, named), funnelReport(id, [range]), liveCatalog()]);
  const giftNames = Object.fromEntries(catalog.map((g) => [g.id, g.name]));
  const series = await dailySeries(id, fresh);
  let extra = null;
  let overviewError;
  try {
    extra = await runReports(id, forOverview);
  } catch (err) {
    overviewError = String(err.message || err);
  }
  const o = extra ? extra.reports : {};

  const t = byRange(rows(r.totals));
  const e = byRange(rows(r.events));
  const p = byRange(rows(r.results));
  const clickRows = byRange(rows(r.clickPages));
  const placesIn = (list) => clickPlaces(list.map((x) => ({ page: x.pagePath, count: x.eventCount })));
  const places = { current: placesIn(clickRows.current), previous: placesIn(clickRows.previous) };
  const now = periodData(t.current, e.current, p.current, places.current);
  const before = periodData(t.previous, e.previous, p.previous, places.previous);

  const clicksBy = (report, dim) => Object.fromEntries(rows(report).map((x) => [x[dim], x.eventCount]));
  const sourceClicks = clicksBy(r.sourceClicks, "sessionSource");
  const deviceClicks = clicksBy(r.deviceClicks, "deviceCategory");
  const sources = rows(r.sources).map((s) => ({ ...s, storeClicks: sourceClicks[s.sessionSource] || 0 }));
  const devices = rows(r.devices).map((d) => ({ ...d, storeClicks: deviceClicks[d.deviceCategory] || 0 }));
  const funnelOut = funnel.steps.length ? funnel : { ...funnel, steps: fallbackFunnel(now) };

  const counted = (report, param, as) => rows(report)
    .filter((x) => notSet(x[`customEvent:${param}`]))
    .map((x) => ({ [as]: x[`customEvent:${param}`], count: x.eventCount }));
  const gifts = r.gifts
    ? giftStats(rows(r.gifts).map((x) => ({ eventName: x.eventName, name: x["customEvent:gift_name"], eventCount: x.eventCount })))
    : null;
  const answerRows = (report, param) =>
    report ? rows(report).map((x) => ({ eventName: x.eventName, value: x[`customEvent:${param}`], eventCount: x.eventCount })) : null;
  const recipientRows = answerRows(r.recipients, "recipient");
  const shareRecipients = recipientRows && shareBreakdown(recipientRows);
  const occasionRows = answerRows(r.occasions, "occasion");
  // Counts by a dimension's value in each period, or nulls while it is unregistered.
  const countsBy = (report, param) => {
    if (!report) return { current: null, previous: null };
    const tally = (list) => {
      const out = {};
      for (const x of list) out[x[`customEvent:${param}`]] = (out[x[`customEvent:${param}`]] || 0) + x.eventCount;
      return out;
    };
    const { current: cur, previous: prev } = byRange(rows(report));
    return { current: tally(cur), previous: tally(prev) };
  };
  const taps = r.giftTaps ? Object.fromEntries(rows(r.giftTaps).map((x) => [x["customEvent:gift_name"], x.eventCount])) : null;
  // Gift page views by gift name; pages of gifts no longer live have no name and stay out.
  const pageViews = {};
  for (const x of rows(r.giftPages)) {
    const name = giftNames[(x.pagePath.match(GIFT_PATH) || [])[1]];
    if (name) pageViews[name] = (pageViews[name] || 0) + x.screenPageViews;
  }
  const methods = countsBy(r.shareMethods, "method");
  const openTypes = countsBy(r.shareOpens, "share_type");

  const destinations = r.destinations ? byRange(rows(r.destinations)) : null;
  const amazonClicks = (list) => list.filter((x) => x["customEvent:destination"] === "amazon").reduce((a, x) => a + x.eventCount, 0);
  const landingClicks = clicksBy(o.landingClicks, "landingPage");
  const landingVisits = Object.fromEntries(rows(o.landings).map((x) => [x.landingPage, x.sessions]));
  const landings = [...new Set([...Object.keys(landingVisits), ...Object.keys(landingClicks)])]
    .filter((page) => page.startsWith("/"))
    .map((page) => ({ page, visits: landingVisits[page] || 0, clicks: landingClicks[page] || 0 }));
  const channelClicks = clicksBy(o.channelClicks, "sessionDefaultChannelGroup");
  const overview = extra && {
    people: { current: now.results.users, previous: before.results.users },
    places,
    amazon: destinations && { current: amazonClicks(destinations.current), previous: amazonClicks(destinations.previous) },
    weeks: shopWeeks(series.rows, series.today),
    channels: rows(o.channels)
      .map((c) => ({ channel: c.sessionDefaultChannelGroup, visits: c.sessions, clicks: channelClicks[c.sessionDefaultChannelGroup] || 0 }))
      .sort((a, b) => b.visits - a.visits),
    landings: landingGroups(landings, giftNames),
    posts: postRows(landings, Object.fromEntries(POSTS.map((p) => [p.slug, p.title]))),
    clicked: gifts && clickedGifts(gifts, catalog).slice(0, 60),
    brandClicks: r.brandClicks ? brandClicks(rows(r.brandClicks).map((x) => ({
      name: x["customEvent:gift_name"], destination: x["customEvent:destination"], clicks: x.eventCount,
    })), catalog) : null,
    relatedOpens: now.events.gift_related_open ? now.events.gift_related_open.eventCount : 0,
    requests: now.events.request_more ? now.events.request_more.totalUsers : 0,
  };

  const trendFrom = addDays(series.today, -(days - 1));
  return {
    days, generatedAt: new Date().toISOString(), today: series.today, missingDims,
    botsFiltered: botsFiltered && series.botsFiltered !== false && (!extra || extra.botsFiltered),
    overview, overviewError,
    totals: now.totals, events: now.events, results: now.results,
    kpis: { current: kpis(now), previous: kpis(before) },
    takeaways: takeaways({ days, current: now, previous: before, funnel: funnelOut, sources, shareRecipients }),
    funnel: funnelOut,
    trend: series.rows.filter((d) => d.date >= trendFrom)
      .map((d) => ({ date: d.date, visitors: d.visitors, quizzes: d.quizzes, storeClicks: d.storeClicks })),
    changes: beforeAfter(series.rows, series.start, series.today, CHANGES),
    sources, devices,
    savedList: { visits: rows(r.emailVisits)[0]?.sessions ?? 0, storeClicks: sourceClicks[EMAIL_SOURCE] || 0 },
    newVsReturning: rows(r.newVsReturning),
    destinations: destinations && destinations.current,
    gifts: gifts && gifts.filter((g) => g.opens || g.clicks).slice(0, 40),
    lowClickGifts: gifts && lowClickGifts(gifts),
    openedGifts: gifts && { fromCards: taps != null, gifts: mostOpenedGifts(gifts, taps, pageViews) },
    rarelyTapped: gifts && taps && rarelyTappedGifts(gifts, taps),
    quizSteps: r.quizSteps ? rows(r.quizSteps) : null,
    recipients: recipientRows && recipientRows
      .filter((x) => x.eventName === "quiz_complete" && notSet(x.value))
      .map((x) => ({ recipient: x.value, count: x.eventCount })),
    interests: r.interests ? counted(r.interests, "interest", "interest") : null,
    resultsBands: r.resultsBands ? counted(r.resultsBands, "results_band", "band") : null,
    shares: {
      current: shareTotals(now, methods.current, openTypes.current),
      previous: shareTotals(before, methods.previous, openTypes.previous),
    },
    copiedGifts: gifts && mostCopiedGifts(gifts),
    shareRecipients,
    shareOccasions: occasionRows && shareBreakdown(occasionRows),
    giftSwapper: {
      events: Object.fromEntries(rows(r.swapEvents).map((x) => [x.eventName, { eventCount: x.eventCount, totalUsers: x.totalUsers }])),
      pages: rows(r.swapPages).map((x) => ({ path: x.pagePath, host: x.hostName, views: x.screenPageViews, users: x.activeUsers })),
    },
  };
}

const AMAZON_LINK = /^https?:\/\/([a-z0-9-]+\.)*(amazon\.[a-z.]+|amzn\.to|a\.co)\//i;

/** Live gifts (row id, name, and whether they have an Amazon link), from the catalog the cron keeps in KV. Empty if it can't be read. */
const storeHost = (link) => {
  try {
    return new URL(String(link || "")).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

async function liveCatalog() {
  try {
    const cached = await GIFTS_CACHE.get(GIFTS_KEY, "json");
    return ((cached && cached.rows) || []).map((g) => ({
      id: g.row_id, name: String(g.Gift || ""), host: storeHost(g.Link), hasAmazon: AMAZON_LINK.test(g.AmazonAltLink || "") || AMAZON_LINK.test(g.Link || ""),
    }));
  } catch {
    return [];
  }
}

/**
 * Closed funnel by user: each step counts people who also did every earlier
 * step. Opening a gift isn't a step, because the cards on results have their
 * own Buy button. GA's funnel can't filter on a page's path, so seeing results
 * is the results_view event.
 */
async function funnelReport(id, dateRanges) {
  const step = (name, expr) => ({ name, filterExpression: expr });
  const ev = (eventName) => ({ funnelEventFilter: { eventName } });
  const steps = [
    step("Visited", { funnelFieldFilter: { fieldName: "eventName", stringFilter: { value: "page_view" } } }),
    step("Started the quiz", { orGroup: { expressions: [ev("quiz_start"), ev("quiz_step_view")] } }),
    step("Finished the quiz", ev("quiz_complete")),
    step("Saw results", ev("results_view")),
    step("Clicked to a store", ev("gift_buy_click")),
  ];
  try {
    const out = await gaFetch(`/v1alpha/properties/${id}:runFunnelReport`, withExclusions({
      dateRanges, funnel: { isOpenFunnel: false, steps },
    }));
    const table = out.funnelTable || {};
    const users = {};
    for (const r of table.rows || []) {
      const stepName = r.dimensionValues[0].value.replace(/^\d+\.\s*/, "");
      users[stepName] = num(r.metricValues[0].value);
    }
    return { closed: true, steps: steps.map((s) => ({ name: s.name, users: users[s.name] || 0 })) };
  } catch (err) {
    return { closed: false, error: String((err && err.message) || err).slice(0, 200), steps: [] };
  }
}
