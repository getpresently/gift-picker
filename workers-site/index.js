import {
  getAssetFromKV,
  serveSinglePageApp,
} from "@cloudflare/kv-asset-handler";
import { serveAnalytics } from "./analytics.js";
import { APPS_SCRIPT_URL, GIFT_PATH, GIFTS_KEY, SWAP_FETCH_ORIGIN } from "./config.js";
import { SHOWCASE_IDS } from "../src/data/showcase.ts";
import { liveThanks, THANKS_INTRO } from "../src/data/thanks.ts";
import { MAX_EMAIL_GIFTS, isValidEmail } from "../src/data/emailList.ts";
import { QUIZ_TITLE } from "../src/data/pageTitles.ts";
import { POSTS, findPost, formatPostDate, parseInline, postShareImageUrl, postsFeaturing, postTitleTag, relatedPosts, segmentHref } from "../src/data/posts.ts";

/**
 * The DEBUG flag will do two things that help during development:
 * 1. we will skip caching on the edge, which makes it easier to
 *    debug.
 * 2. we will return an error message on exception in your Response rather
 *    than the default 404.html page.
 */
const DEBUG = false;

/**
 * Gift database endpoint (same Apps Script web app the client uses). It takes
 * 18-40s to answer, so pages never wait on it: the cron below copies the live
 * rows into the GIFTS_CACHE KV namespace and requests read from there.
 */
const GIFTS_ENDPOINT = `${APPS_SCRIPT_URL}?tab=Gifts`;

const SITE_ORIGIN = "https://giftpicker.io";
const SITEMAP_KEY = "sitemap:xml:v1";
// Full live rows for the quiz results page, served at /api/gifts.
const FULL_KEY = "gifts:full:v1";
// How long a page request will wait on the origin when KV is empty (first deploy).
const COLD_WAIT_MS = 2500;
// Only the fields prerendering and the sitemap need; keeps the KV value small
// so parsing it stays well inside the per-request CPU budget.
const SLIM_FIELDS = ["row_id", "Gift", "Brand", "Description", "PhotoAddress", "Link",
                     "AmazonAltLink", "Price", "PriceMax", "BillingPeriod"];
// The only columns the quiz reads (adaptRow and isShownOnSite in
// src/data/giftsApi.ts). Curation notes (Feedback), dates, and anything else
// in the sheet stay private (Dalia, 11/24).
const PUBLIC_FIELDS = [...SLIM_FIELDS, "Age", "Type", "Interests", "Primary interest", "Relation",
                       "Occasion", "Gender", "Twin group", "Status", "Review status"];

/**
 * Stamps each row with `updated`, the day its page's content last changed, for
 * the sitemap's lastmod. The sheet's own dates never leave through its public
 * GET (Dalia, 11/24), so this compares each row with the copy the last refresh
 * kept: a new or edited gift gets today, an unchanged one keeps its day. Gifts
 * unchanged since this began have no day; a guessed date would teach search
 * engines to ignore the real ones. With nothing to compare against (an empty
 * or unreadable KV), nothing is stamped.
 */
function stampChanges(rows, before) {
  const today = new Date().toISOString().slice(0, 10);
  const old = new Map((before || []).map((r) => [r.row_id, r]));
  if (!old.size) return;
  for (const row of rows) {
    const prev = old.get(row.row_id);
    const same = prev && SLIM_FIELDS.every((k) => String(prev[k] ?? "") === String(row[k] ?? ""));
    const day = same ? prev.updated : today;
    if (day) row.updated = day;
  }
}

const AMAZON_TAG = "dalia0f8-20";
const ASIN_RE = /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN|o\/ASIN)\/([A-Z0-9]{10})(?:[/?&#]|$)/i;

addEventListener("scheduled", (event) => {
  event.waitUntil(refreshGifts());
});

addEventListener("fetch", (event) => {
  try {
    event.respondWith(handleEvent(event));
  } catch (e) {
    if (DEBUG) {
      return event.respondWith(
        new Response(e.message || e.toString(), {
          status: 500,
        })
      );
    }
    event.respondWith(new Response("Internal Error", { status: 500 }));
  }
});

async function handleEvent(event) {
  const url = new URL(event.request.url);
  // One address per page for search engines: www and the old /home URL
  // redirect permanently to the apex home page.
  if (url.hostname === "www.giftpicker.io") {
    url.hostname = "giftpicker.io";
    return Response.redirect(url.toString(), 301);
  }
  if (url.pathname.replace(/\/+$/, "") === "/home") {
    return Response.redirect(`${SITE_ORIGIN}/${url.search}`, 301);
  }

  // GiftSwapper's information page, proxied from the swap app so it lives on
  // giftpicker.io (and its search ranking). Only /gift-swap and its FAQ; the
  // app's own pages stay on its address.
  const swapPath = url.pathname.replace(/\/+$/, "");
  if (swapPath === "/gift-swap" || swapPath === "/gift-swap/faq") {
    return proxyGiftSwap(event.request, url, swapPath);
  }

  // Dynamic sitemap: /, /quiz, /about, /brands, /thanks, /gift-swap, the blog, plus one URL per live gift.
  if (url.pathname === "/sitemap.xml") {
    return serveSitemap(event);
  }

  // Short link for the 2026 Product Hunt launch. PH cuts long URLs in comments
  // and notification emails to "https://www.producthunt.com/prod...".
  if (url.pathname.replace(/\/+$/, "") === "/ph") {
    return Response.redirect("https://www.producthunt.com/products/giftpicker-by-presently/launches/giftpicker", 302);
  }

  // Numbers for the Analytics tab in /review (GA4 data, password-gated).
  if (url.pathname === "/api/analytics") {
    return serveAnalytics(event.request, url);
  }

  // Live catalog for the results page, straight from KV (the site falls
  // back to Apps Script if this ever answers with an error).
  if (url.pathname === "/api/gifts") {
    return serveGiftsApi();
  }

  // The homepage carousel's gifts: id, name, brand, and photo only, so the
  // homepage never downloads the full catalog.
  if (url.pathname === "/api/showcase") {
    return serveShowcase(event);
  }

  // "Email my saved gifts" from the saved-gifts sheet.
  if (url.pathname === "/api/email-list") {
    return serveEmailList(event);
  }

  let options = {};

  /**
   * Single-page app: serve index.html for any non-file route so the
   * client-side router handles /quiz, /results, /gift/:id on direct
   * load, refresh, and shared links instead of 404ing.
   */
  options.mapRequestToAsset = serveSinglePageApp;

  try {
    if (DEBUG) {
      // customize caching
      options.cacheControl = {
        bypassCache: true,
      };
    }
    const page = await getAssetFromKV(event, options);

    // allow headers to be altered
    let response = new Response(page.body, page);

    // A path the app has no page for gets the SPA shell with a 404 and noindex,
    // so search engines don't index it as another copy of the home page.
    if (!/\.[a-z0-9]+$/i.test(url.pathname) && !APP_ROUTE.test(url.pathname)) {
      response = await notFoundPage(response, "Page not found · GiftPicker");
    }

    // Per-gift pages: rewrite the served index.html with gift-specific
    // title/meta/OG/JSON-LD and a static content block so the URL is
    // fully indexable by crawlers that don't execute JavaScript. Any
    // failure falls back to the untouched SPA shell.
    const giftMatch = url.pathname.match(GIFT_PATH);
    if (giftMatch) {
      try {
        const rewritten = await prerenderGiftPage(event, response, giftMatch[1]);
        if (rewritten) response = rewritten;
      } catch (e) {
        // fall through with the plain SPA shell
      }
    }

    // Blog index and posts: same idea, from the post data in src/data/posts.ts.
    // An unknown slug gets the SPA shell (React shows "not found") with a 404.
    const blogMatch = url.pathname.match(/^\/blog(?:\/([^/]+))?\/?$/);
    if (blogMatch) {
      try {
        response = await prerenderBlog(event, response, blogMatch[1]);
      } catch (e) {
        // fall through with the plain SPA shell
      }
    }

    const staticPage = STATIC_PAGES[url.pathname.replace(/\/+$/, "") || "/"];
    if (staticPage) {
      try {
        // /thanks lists only the gifts that are live right now.
        const page = staticPage.thanks ? { ...staticPage, html: thanksHtml(await loadGifts(event)) } : staticPage;
        response = await prerenderStaticPage(response, url.pathname.replace(/\/+$/, ""), page);
      } catch (e) {
        // fall through with the plain SPA shell
      }
    }

    // The internal review tool must never be indexed.
    if (url.pathname.startsWith("/review")) {
      try {
        const html = await response.text();
        const out = replaceBetween(html, "<!--gp-meta-->", "<!--/gp-meta-->", `\n\t<meta name="robots" content="noindex, nofollow"/>`)
          .replace(/<title>[^<]*<\/title>/, "<title>GiftPicker</title>");
        response = new Response(out, { status: response.status, headers: response.headers });
      } catch (e) {
        // fall through with the plain SPA shell; the header below still applies
      }
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      response.headers.set("Cache-Control", "no-store");
    }
    // Results are per-visitor quiz output: previews still work, search skips them.
    if (url.pathname.startsWith("/results")) {
      response.headers.set("X-Robots-Tag", "noindex, follow");
    }

    // The workers.dev copy of the site must not compete with giftpicker.io in search.
    if (url.hostname.endsWith(".workers.dev")) {
      response.headers.set("X-Robots-Tag", "noindex");
    }

    response.headers.set("X-XSS-Protection", "1; mode=block");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("Referrer-Policy", "unsafe-url");
    response.headers.set("Feature-Policy", "none");

    return response;
  } catch (e) {
    // if an error is thrown try to serve the asset at 404.html
    if (!DEBUG) {
      try {
        let notFoundResponse = await getAssetFromKV(event, {
          mapRequestToAsset: (req) =>
            new Request(`${new URL(req.url).origin}/404.html`, req),
        });

        return new Response(notFoundResponse.body, {
          ...notFoundResponse,
          status: 404,
        });
      } catch (e) {}
    }

    return new Response(e.message || e.toString(), { status: 500 });
  }
}

/** Shown on the site: Status Live AND Review status TRUE (Dalia approved it in /review). */
function isLive(row) {
  const reviewed = row["Review status"] === true || String(row["Review status"] || "").trim().toUpperCase() === "TRUE";
  return String(row.Status || "").trim().toLowerCase() === "live" && reviewed;
}

/**
 * Pull the catalog from Apps Script and store the live rows (slimmed) plus a
 * ready-made sitemap in KV. Runs from the cron; never overwrites good data
 * with an empty or failed response.
 */
async function refreshGifts() {
  const res = await fetch(GIFTS_ENDPOINT, { redirect: "follow" });
  if (!res.ok) throw new Error(`gifts fetch ${res.status}`);
  const json = await res.json();
  const all = Array.isArray(json.data) ? json.data : [];
  const rows = all.filter(isLive).map((r) => {
    const slim = {};
    for (const k of SLIM_FIELDS) if (r[k] !== undefined && r[k] !== "") slim[k] = r[k];
    return slim;
  });
  if (!rows.length) throw new Error("gifts fetch returned no live rows");
  let before = null;
  try {
    before = (await GIFTS_CACHE.get(GIFTS_KEY, { type: "json" }))?.rows;
  } catch (e) {}
  stampChanges(rows, before);
  const publicRows = all.filter(isLive).map((r) => {
    const out = {};
    for (const k of PUBLIC_FIELDS) if (r[k] !== undefined && r[k] !== "") out[k] = r[k];
    return out;
  });
  await GIFTS_CACHE.put(FULL_KEY, JSON.stringify({ data: publicRows }));
  await GIFTS_CACHE.put(GIFTS_KEY, JSON.stringify({ at: Date.now(), rows }));
  await GIFTS_CACHE.put(SITEMAP_KEY, buildSitemap(rows));
  return rows;
}

/**
 * Live gift rows for a request. Normally an instant KV read. If KV is empty
 * (first deploy), race the origin against a short timeout so the page is never
 * held hostage by Apps Script; the refresh keeps going in the background.
 */
async function loadGifts(event) {
  try {
    const cached = await GIFTS_CACHE.get(GIFTS_KEY, { type: "json" });
    if (cached && Array.isArray(cached.rows)) return cached.rows;
  } catch (e) {}
  const refresh = refreshGifts();
  event.waitUntil(refresh.catch(() => {}));
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), COLD_WAIT_MS));
  return Promise.race([refresh.catch(() => null), timeout]);
}

async function serveGiftsApi() {
  let body = null;
  try {
    body = await GIFTS_CACHE.get(FULL_KEY);
  } catch (e) {}
  if (!body) {
    return new Response(JSON.stringify({ error: "unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(body, {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" },
  });
}

/** The live SHOWCASE_IDS gifts that have a photo, in carousel order. */
async function serveShowcase(event) {
  const rows = (await loadGifts(event)) || [];
  const byId = new Map(rows.map((g) => [g.row_id, g]));
  const gifts = SHOWCASE_IDS.map((id) => byId.get(id))
    .filter((g) => g && g.PhotoAddress)
    .map((g) => ({ id: g.row_id, name: g.Gift, brand: g.Brand || "", image: g.PhotoAddress }));
  return new Response(JSON.stringify({ gifts }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": gifts.length ? "public, max-age=600" : "no-store",
    },
  });
}

// Ad-click and other affiliates' tracking parameters (same list as src/data/affiliate.ts).
const FOREIGN_TRACKING = /^(?:utm_\w+|gclid|gbraid|wbraid|gclsrc|msclkid|fbclid|sscid|irgwc|irclickid|clickid|cjevent|cm_ven|cm_cat|cm_pla|campaignid|adgroupid|targetid|mkwid|pcrid)$/i;

/** Amazon links carry the Associates tag; other links lose any foreign tracking parameters. */
function affiliateUrl(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)amazon\.com$/i.test(u.hostname)) {
      const keys = [...u.searchParams.keys()].filter((k) => FOREIGN_TRACKING.test(k));
      for (const k of keys) u.searchParams.delete(k);
      return keys.length ? u.toString() : url;
    }
    const m = u.pathname.match(ASIN_RE);
    if (m) return `https://www.amazon.com/dp/${m[1].toUpperCase()}?tag=${AMAZON_TAG}`;
    u.searchParams.set("tag", AMAZON_TAG);
    return u.toString();
  } catch (e) {
    return url;
  }
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Human price label from the raw sheet row (display only), rounded to whole
 *  dollars like the app; the JSON-LD offer below keeps the exact price. */
function priceLabel(row) {
  const exact = Number(row.Price);
  if (!Number.isFinite(exact) || exact <= 0) return "";
  const price = Math.round(exact);
  const per =
    String(row.BillingPeriod || "").trim() === "monthly"
      ? "/mo"
      : String(row.BillingPeriod || "").trim() === "weekly"
        ? "/wk"
        : "";
  const max = row.PriceMax;
  if (String(max).trim().toLowerCase() === "open") return `$${price}+${per}`;
  const maxNum = Math.round(Number(max));
  if (Number.isFinite(maxNum) && maxNum > price) return `$${price}-$${maxNum}${per}`;
  return `$${price}${per}`;
}

/**
 * Swap the gp-meta and gp-static marker blocks in the SPA shell for
 * gift-specific content. Returns null if the gift isn't found (the
 * plain shell is served and React shows its not-found state).
 */
async function prerenderGiftPage(event, response, giftId) {
  const gifts = await loadGifts(event);
  if (!gifts) return null;
  // KV only holds live rows, so a miss means retired, rejected, or unknown.
  const row = gifts.find((g) => g.row_id === giftId);
  if (!row) return notFoundPage(response, "Gift not found · GiftPicker");

  const html = await response.text();

  const name = escapeHtml(row.Gift);
  const brand = escapeHtml(row.Brand);
  const desc = escapeHtml(String(row.Description || "").slice(0, 300));
  const image = escapeHtml(row.PhotoAddress || `${SITE_ORIGIN}/logo512.png`);
  const label = priceLabel(row);
  const pageUrl = `${SITE_ORIGIN}/gift/${giftId}`;
  // Built from the raw values and escaped once; name/brand above are already escaped.
  const title = escapeHtml(row.Brand ? `${row.Gift} by ${row.Brand} · GiftPicker` : `${row.Gift} · GiftPicker`);
  const metaDesc = desc || `${name}${brand ? ` from ${brand}` : ""}, a hand-curated gift pick on GiftPicker.`;
  const buyLink = escapeHtml(affiliateUrl(row.AmazonAltLink || row.Link || `${SITE_ORIGIN}/quiz`));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: String(row.Gift ?? ""),
    description: String(row.Description ?? ""),
    image: String(row.PhotoAddress ?? ""),
    url: pageUrl,
  };
  if (row.Brand) jsonLd.brand = { "@type": "Brand", name: String(row.Brand) };
  const priceNum = Number(row.Price);
  if (Number.isFinite(priceNum) && priceNum > 0) {
    jsonLd.offers = {
      "@type": "Offer",
      price: String(priceNum),
      priceCurrency: "USD",
      url: String(row.Link || row.AmazonAltLink || pageUrl),
      availability: "https://schema.org/InStock",
    };
  }

  const metaBlock = `
	<meta name="description" content="${metaDesc}"/>
	<link rel="canonical" href="${pageUrl}"/>
	<meta property="og:type" content="product"/>
	<meta property="og:site_name" content="GiftPicker"/>
	<meta property="og:title" content="${title}"/>
	<meta property="og:description" content="${metaDesc}"/>
	<meta property="og:url" content="${pageUrl}"/>
	<meta property="og:image" content="${image}"/>
	<meta name="twitter:card" content="summary_large_image"/>
	<meta name="twitter:title" content="${title}"/>
	<meta name="twitter:description" content="${metaDesc}"/>
	<meta name="twitter:image" content="${image}"/>
	<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;

  const staticBlock = `
	<div style="max-width:720px;margin:0 auto;padding:48px 24px;font-family:Geist,system-ui,sans-serif;color:#231410;background:#FBF1E1;line-height:1.6;">
		${brand ? `<p style="text-transform:uppercase;letter-spacing:0.14em;font-size:12px;margin:0 0 8px;">${brand}</p>` : ""}
		<h1 style="font-size:36px;line-height:1.1;margin:0 0 12px;">${name}</h1>
		${label ? `<p style="font-size:20px;margin:0 0 12px;">${escapeHtml(label)}</p>` : ""}
		${desc ? `<p>${desc}</p>` : ""}
		<p><a href="${buyLink}" rel="sponsored noopener" style="color:#C4477E;">Buy this gift</a></p>${featuredInHtml(giftId)}
		<p>This is a hand-curated gift pick on <a href="${SITE_ORIGIN}/" style="color:#C4477E;">GiftPicker</a>, a free 30-second gift finder quiz that recommends genuinely good gifts from 800+ brands. <a href="${SITE_ORIGIN}/quiz" style="color:#C4477E;">Take the quiz</a> to get picks tailored to your recipient.</p>
		<p style="font-size:12px;color:#8a7a72;">As an Amazon Associate, GiftPicker earns from qualifying purchases.</p>
	</div>`;

  let out = replaceBetween(html, "<!--gp-meta-->", "<!--/gp-meta-->", metaBlock);
  out = replaceBetween(out, "<!--gp-static-->", "<!--/gp-static-->", staticBlock);
  // Swap the tab title too (it lives outside the meta markers).
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);

  return new Response(out, {
    status: 200,
    headers: response.headers,
  });
}

/** "Featured in" links to the blog posts that recommend a gift (empty when none do). */
function featuredInHtml(giftId) {
  const posts = postsFeaturing(giftId);
  if (!posts.length) return "";
  const links = posts
    .map((p) => `<a href="${SITE_ORIGIN}/blog/${p.slug}" style="color:#C4477E;">${escapeHtml(p.title)}</a>`)
    .join(", ");
  return `\n\t\t<p>Featured in: ${links}</p>`;
}

function replaceBetween(html, startMarker, endMarker, replacement) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) return html;
  return (
    html.slice(0, start + startMarker.length) +
    replacement +
    html.slice(end)
  );
}

/* ------------------------------------------------------------------ *
 * "Email my saved gifts" (POST /api/email-list, from SavedSheet.tsx).
 * The worker sends the list through Resend, from hello@giftpicker.io, with
 * the API key in the RESEND_API_KEY secret (set by Dalia with
 * `npx wrangler secret put RESEND_API_KEY`). Then it posts the address to
 * the Apps Script ("savedlist"), which keeps it in the private "Saved list
 * emails" tab.
 * Limits stop the form from being used to email strangers: 5 sends an hour
 * per IP address and 3 a day per recipient, counted in KV.
 * ------------------------------------------------------------------ */
const EMAIL_FROM = "GiftPicker <hello@giftpicker.io>";
// hello@giftpicker.io is an alias that reaches Dalia, so replies land with her.
const EMAIL_REPLY_TO = "hello@giftpicker.io";
const EMAIL_SENDS_PER_IP_HOUR = 5;
const EMAIL_SENDS_PER_TO_DAY = 3;

const jsonResponse = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Adds one to a KV counter and reports whether it was already at the limit. */
async function overLimit(key, limit, ttl) {
  const count = Number((await GIFTS_CACHE.get(key)) || 0);
  if (count >= limit) return true;
  await GIFTS_CACHE.put(key, String(count + 1), { expirationTtl: ttl });
  return false;
}

// Links in the saved-list email carry these tags, so GA credits the visits
// (and any store clicks after them) to the email in the Sources report.
const EMAIL_UTM = "utm_source=saved_list_email&utm_medium=email&utm_campaign=saved_list";
const emailLink = (path) => `${SITE_ORIGIN}${path}?${EMAIL_UTM}`;

function rowPrice(row) {
  const p = Number(row.Price);
  if (!Number.isFinite(p) || p <= 0) return "";
  const fmt = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  const max = Number(row.PriceMax);
  const range = Number.isFinite(max) && max > p ? `${fmt(p)} to ${fmt(max)}` : String(row.PriceMax || "").toLowerCase() === "open" ? `${fmt(p)}+` : fmt(p);
  return row.BillingPeriod === "monthly" ? `${range}/month` : row.BillingPeriod === "weekly" ? `${range}/week` : range;
}

/**
 * The saved-list email. Every gift links back to its page on giftpicker.io
 * (View gift), not to a store: the buy click then happens on the site, where
 * it is tracked and tagged like any other, and the email needs no affiliate
 * disclosure.
 */
function savedListEmail(rows) {
  const items = rows
    .map((r, i) => {
      const page = emailLink(`/gift/${r.row_id}`);
      const img = r.PhotoAddress
        ? `<td width="96" style="padding:0 16px 0 0;vertical-align:top;"><a href="${escapeHtml(page)}"><img src="${escapeHtml(r.PhotoAddress)}" width="96" height="96" alt="" style="display:block;width:96px;height:96px;object-fit:cover;border-radius:14px;"/></a></td>`
        : "";
      return `<tr><td style="padding:14px 0;${i ? "border-top:1px solid #eadfcf;" : ""}"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${img}<td style="vertical-align:top;font-family:Helvetica,Arial,sans-serif;">
        <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#8a7a72;">${escapeHtml(r.Brand || "")}</div>
        <div style="font-size:16px;font-weight:bold;margin:2px 0 4px;"><a href="${escapeHtml(page)}" style="color:#231410;text-decoration:none;">${escapeHtml(r.Gift || "")}</a></div>
        <div style="font-size:14px;color:#231410;">${rowPrice(r) ? `${escapeHtml(rowPrice(r))} &nbsp;·&nbsp; ` : ""}<a href="${escapeHtml(page)}" style="color:#C4477E;font-weight:bold;text-decoration:none;">View gift →</a></div>
      </td></tr></table></td></tr>`;
    })
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#FBF1E1;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF1E1;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFCF5;border-radius:20px;padding:28px;">
      <tr><td align="center" style="padding-bottom:22px;border-bottom:1px solid #eadfcf;"><a href="${escapeHtml(emailLink("/"))}"><img src="${SITE_ORIGIN}/email-logo.png" width="210" height="65" alt="GiftPicker" style="display:block;width:210px;height:65px;border:0;margin:0 auto;"/></a></td></tr>
      <tr><td style="height:22px;line-height:22px;font-size:0;">&nbsp;</td></tr>
      <tr><td style="font-family:Georgia,serif;font-size:28px;color:#231410;padding-bottom:6px;">Your saved gifts</td></tr>
      <tr><td style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#6b5a52;padding-bottom:16px;">Here are the gifts you saved on GiftPicker, ready when you are.</td></tr>
      ${items}
      <tr><td align="center" style="padding-top:26px;border-top:1px solid #eadfcf;"><a href="${escapeHtml(emailLink("/quiz"))}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#FBE3DA;color:#B83A6F;font-family:Helvetica,Arial,sans-serif;font-size:14px;font-weight:bold;text-decoration:none;">Find more gifts</a></td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td align="center" style="padding:18px 8px 0;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#8a7a72;">Have any requests or suggestions? Reply to this email!</td></tr></table>
  </td></tr></table></body></html>`;
  const text = ["Your saved gifts from GiftPicker", ""]
    .concat(rows.map((r) => `${r.Gift}${r.Brand ? ` (${r.Brand})` : ""}${rowPrice(r) ? `, ${rowPrice(r)}` : ""}\n${emailLink(`/gift/${r.row_id}`)}`))
    .concat(["", `Find more gifts: ${emailLink("/quiz")}`, "", "Have any requests or suggestions? Reply to this email!"])
    .join("\n");
  return { html, text };
}

async function serveEmailList(event) {
  const req = event.request;
  if (req.method !== "POST") return jsonResponse({ error: "method" }, 405);
  if (Number(req.headers.get("content-length") || 0) > 8000) return jsonResponse({ error: "too large" }, 413);
  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "bad json" }, 400);
  }
  // The honeypot: people never fill it, so answer as if it worked.
  if (body.hp) return jsonResponse({ ok: true });
  const email = String(body.email || "").trim();
  const ids = Array.isArray(body.ids) ? body.ids.filter((x) => /^r\d{1,6}$/.test(String(x))).slice(0, MAX_EMAIL_GIFTS) : [];
  if (!isValidEmail(email) || !ids.length) return jsonResponse({ error: "invalid" }, 400);
  if (typeof RESEND_API_KEY === "undefined" || !RESEND_API_KEY) return jsonResponse({ error: "not configured" }, 503);

  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const hour = Math.floor(Date.now() / 3600e3);
  const day = Math.floor(Date.now() / 864e5);
  const toKey = await sha256Hex(email.toLowerCase());
  if (await overLimit(`email:ip:${ip}:${hour}`, EMAIL_SENDS_PER_IP_HOUR, 3600)) return jsonResponse({ error: "limit" }, 429);
  if (await overLimit(`email:to:${toKey}:${day}`, EMAIL_SENDS_PER_TO_DAY, 86400)) return jsonResponse({ error: "limit" }, 429);

  const rows = (await loadGifts(event)) || [];
  const byId = new Map(rows.map((r) => [r.row_id, r]));
  const picked = ids.map((id) => byId.get(id)).filter(Boolean);
  if (!picked.length) return jsonResponse({ error: "no gifts" }, 400);

  const { html, text } = savedListEmail(picked);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: [email], reply_to: EMAIL_REPLY_TO, subject: "Your saved gifts from GiftPicker", html, text }),
  });
  if (!sent.ok) return jsonResponse({ error: "send failed" }, 502);

  event.waitUntil(
    fetch(APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({ type: "savedlist", email, optIn: body.optIn === true, ids: picked.map((r) => r.row_id), clientId: String(body.clientId || "").slice(0, 80), at: new Date().toISOString() }),
    }).catch(() => {}),
  );
  return jsonResponse({ ok: true });
}

/**
 * Non-gift pages that should be indexed under their own URL. Without this,
 * they'd inherit the home page's canonical, title, and description.
 */
const STATIC_PAGES = {
  "/quiz": {
    title: QUIZ_TITLE,
    description:
      "Take the free gift finder quiz: five quick questions about who it's for, the occasion, their interests, the vibe, and your budget, then hand-picked gifts.",
    body:
      "Answer five quick questions about the person you're shopping for: who they are to you and their age, the occasion, up to three of their interests, the vibe, and your budget. You'll get a ranked list of hand-picked gifts, each with a match score, a price, and a link to buy it from the brand or Amazon. It takes about 30 seconds, it's free, and you don't need an account.",
  },
  "/brands": {
    title: "For brands: submit a gift for review · GiftPicker",
    description:
      "Submit your product to GiftPicker's hand-curated gift catalog for a free editorial review, or apply for a clearly labeled sponsored placement with a 48-hour review.",
    body:
      "Brands can submit a product for a free editorial review, which takes 2 to 4 weeks. Our team reviews it the same way we review every gift in the catalog, and if it fits, we add it and match it to the shoppers it suits. We accept about 1% of the brands that apply. Brands can also apply for a sponsored placement: we review the product within 48 hours, and if it passes, it gets more visibility for a full year in the results it matches. Sponsored gifts are always labeled and only appear for shoppers whose answers they fit.",
  },
  "/about": {
    title: "About us · GiftPicker",
    description: "Who runs GiftPicker, how it started, how we choose the gifts, and how to reach us.",
    body:
      "GiftPicker is a free gift finder. You answer five quick questions about the person you're shopping for, and we show you gifts that suit them, with a price and a link to buy each one. It began in 2021 as a side project by a team of interns at Presently, and we rebuilt it in 2026 with a much bigger catalog. Our team picks every gift by hand, from more than 800 brands. Questions? Email hello@giftpicker.io.",
  },
  "/privacy": {
    title: "Privacy Policy · GiftPicker",
    description: "How GiftPicker handles your data: no account, no selling of personal information, and minimal analytics.",
  },
  "/terms": {
    title: "Terms of Use · GiftPicker",
    description: "The terms for using GiftPicker, a free gift recommendation quiz with hand-curated picks from independent merchants.",
  },
  "/thanks": {
    title: "Thanks · GiftPicker",
    description: "The people and gift guides that led us to gifts in GiftPicker's hand-curated catalog, and the gifts each one inspired.",
    thanks: true,
  },
};

/** /thanks crawler copy from src/data/thanks.ts, listing only live gifts (none if the catalog can't load). */
function thanksHtml(rows) {
  const live = new Set((rows || []).map((g) => g.row_id));
  const sources = liveThanks(live)
    .map(
      (s) => `
		<h2>${escapeHtml(s.by)}</h2>
		<p>${inlineHtml(s.note, live)}</p>
		<ul>${s.gifts.map((g) => `<li><a href="${SITE_ORIGIN}/gift/${g.id}" ${LINK_STYLE}>${escapeHtml(g.label)}</a></li>`).join("")}</ul>`,
    )
    .join("");
  return `
	<div style="max-width:720px;margin:0 auto;padding:48px 24px;font-family:Geist,system-ui,sans-serif;color:#231410;background:#FBF1E1;line-height:1.6;">
		<h1 style="font-size:36px;line-height:1.1;margin:0 0 12px;">Thanks</h1>
		<p>${escapeHtml(THANKS_INTRO)}</p>${sources}
		<p><a href="${SITE_ORIGIN}/" style="color:#C4477E;">GiftPicker</a> is a free 30-second gift finder quiz with hand-curated picks from 800+ brands.</p>
	</div>`;
}

async function prerenderStaticPage(response, path, page) {
  const html = await response.text();
  const pageUrl = `${SITE_ORIGIN}${path}`;
  const title = escapeHtml(page.title);
  const desc = escapeHtml(page.description);
  const metaBlock = `
	<meta name="description" content="${desc}"/>
	<link rel="canonical" href="${pageUrl}"/>
	<meta property="og:type" content="website"/>
	<meta property="og:site_name" content="GiftPicker"/>
	<meta property="og:title" content="${title}"/>
	<meta property="og:description" content="${desc}"/>
	<meta property="og:url" content="${pageUrl}"/>
	<meta property="og:image" content="${DEFAULT_OG_IMAGE}"/>
	<meta property="og:image:width" content="1200"/>
	<meta property="og:image:height" content="630"/>
	<meta name="twitter:card" content="summary_large_image"/>
	<meta name="twitter:title" content="${title}"/>
	<meta name="twitter:description" content="${desc}"/>
	<meta name="twitter:image" content="${DEFAULT_OG_IMAGE}"/>`;
  let out = replaceBetween(html, "<!--gp-meta-->", "<!--/gp-meta-->", metaBlock);
  if (page.html) {
    out = replaceBetween(out, "<!--gp-static-->", "<!--/gp-static-->", page.html);
  } else if (page.body) {
    const staticBlock = `
	<div style="max-width:720px;margin:0 auto;padding:48px 24px;font-family:Geist,system-ui,sans-serif;color:#231410;background:#FBF1E1;line-height:1.6;">
		<h1 style="font-size:36px;line-height:1.1;margin:0 0 12px;">${escapeHtml(page.title.split(" · ")[0])}</h1>
		<p>${escapeHtml(page.body)}</p>
		<p><a href="${SITE_ORIGIN}/" style="color:#C4477E;">GiftPicker</a> is a free 30-second gift finder quiz with hand-curated picks from 800+ brands.</p>
	</div>`;
    out = replaceBetween(out, "<!--gp-static-->", "<!--/gp-static-->", staticBlock);
  }
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  return new Response(out, { status: response.status, headers: response.headers });
}

function buildSitemap(rows) {
  const postDate = (p) => p.updated || p.published;
  const urls = [{ loc: `${SITE_ORIGIN}/` }, { loc: `${SITE_ORIGIN}/quiz` }, { loc: `${SITE_ORIGIN}/about` }, { loc: `${SITE_ORIGIN}/brands` }, { loc: `${SITE_ORIGIN}/thanks` }, { loc: `${SITE_ORIGIN}/gift-swap` }, { loc: `${SITE_ORIGIN}/gift-swap/faq` }]
    .concat(POSTS.length ? [{ loc: `${SITE_ORIGIN}/blog`, lastmod: POSTS.map(postDate).sort().pop() }] : [])
    .concat(POSTS.map((p) => ({ loc: `${SITE_ORIGIN}/blog/${p.slug}`, lastmod: postDate(p) })))
    .concat((rows || []).map((g) => ({ loc: `${SITE_ORIGIN}/gift/${g.row_id}`, lastmod: g.updated })));
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls
      .map((u) => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
      .join("\n") +
    `\n</urlset>\n`
  );
}

/** /sitemap.xml: static routes, the blog, and one entry per live gift with the day its details last changed, prebuilt in KV. */
async function serveSitemap(event) {
  let body = null;
  try {
    body = await GIFTS_CACHE.get(SITEMAP_KEY);
  } catch (e) {}
  if (!body) body = buildSitemap(await loadGifts(event));
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

/**
 * Blog: /blog and /blog/:slug get their own title, meta, canonical, OG tags,
 * JSON-LD, and a static copy of the page for crawlers, built from the post
 * data in src/data/posts.ts (the same file the React pages read).
 */

const BLOG_TITLE = "Gift guides · GiftPicker";
const BLOG_DESCRIPTION =
  "Gift guides from GiftPicker: practical advice for choosing gifts for coworkers, partners, family, and friends, with picks from our hand-curated catalog.";
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.png?v=20261123`;
const ORG = {
  "@type": "Organization",
  name: "GiftPicker",
  url: `${SITE_ORIGIN}/`,
  logo: { "@type": "ImageObject", url: `${SITE_ORIGIN}/logo512.png` },
};
const STATIC_WRAP =
  'style="max-width:720px;margin:0 auto;padding:48px 24px;font-family:Geist,system-ui,sans-serif;color:#231410;background:#FBF1E1;line-height:1.6;"';
const LINK_STYLE = 'style="color:#C4477E;"';

/** JSON for a <script> tag; "<" is escaped so text can never close the tag. */
function jsonLdScript(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

/** Several schema.org nodes as one JSON-LD graph. */
function jsonLdGraph(nodes) {
  return jsonLdScript({ "@context": "https://schema.org", "@graph": nodes });
}

function breadcrumbs(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
  };
}

function blogMetaBlock({ title, description, url, type, image = DEFAULT_OG_IMAGE, imageAlt, extra = "", jsonLd }) {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const alt = escapeHtml(imageAlt || title);
  return `
	<meta name="description" content="${d}"/>
	<link rel="canonical" href="${url}"/>
	<meta name="robots" content="index, follow, max-image-preview:large"/>
	<meta property="og:type" content="${type}"/>
	<meta property="og:site_name" content="GiftPicker"/>
	<meta property="og:title" content="${t}"/>
	<meta property="og:description" content="${d}"/>
	<meta property="og:url" content="${url}"/>
	<meta property="og:image" content="${image}"/>
	<meta property="og:image:width" content="1200"/>
	<meta property="og:image:height" content="630"/>
	<meta property="og:image:alt" content="${alt}"/>${extra}
	<meta name="twitter:card" content="summary_large_image"/>
	<meta name="twitter:title" content="${t}"/>
	<meta name="twitter:description" content="${d}"/>
	<meta name="twitter:image" content="${image}"/>
	<meta name="twitter:image:alt" content="${alt}"/>
	${jsonLdGraph(jsonLd)}`;
}

/**
 * Post text to HTML. Gift links point at the gift page while the gift is live
 * (`live` is null when the catalog couldn't be read, and then links stay).
 */
function inlineHtml(text, live) {
  return parseInline(text)
    .map((s) => {
      const target = segmentHref(s, live);
      if (!target) return escapeHtml(s.text);
      const href = target.startsWith("/") ? `${SITE_ORIGIN}${target}` : target;
      return `<a href="${escapeHtml(href)}" ${LINK_STYLE}>${escapeHtml(s.text)}</a>`;
    })
    .join("");
}

// Paths with a page in src/App.tsx (the home page, quiz, results, gift pages,
// info pages, the blog, and the review tool). Keep in step with App.tsx.
const APP_ROUTE = /^\/(?:quiz|results|about|privacy|terms|thanks|brands|review|blog(?:\/[^/]+)?|gift\/[^/]+)?\/?$/;

/** The SPA shell with a 404 status, a noindex tag, and the given title. */
async function notFoundPage(response, title) {
  const html = await response.text();
  return new Response(withPage(html, title, `\n\t<meta name="robots" content="noindex"/>`), { status: 404, headers: response.headers });
}

function withPage(html, title, metaBlock, staticBlock) {
  let out = replaceBetween(html, "<!--gp-meta-->", "<!--/gp-meta-->", metaBlock);
  if (staticBlock) out = replaceBetween(out, "<!--gp-static-->", "<!--/gp-static-->", staticBlock);
  return out.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
}

function blogIndexHtml(html) {
  const url = `${SITE_ORIGIN}/blog`;
  const blog = {
    "@type": "Blog",
    "@id": `${url}#blog`,
    name: "GiftPicker gift guides",
    description: BLOG_DESCRIPTION,
    url,
    publisher: ORG,
    blogPost: POSTS.map((p) => ({
      "@type": "BlogPosting",
      headline: p.title,
      description: p.description,
      url: `${url}/${p.slug}`,
      datePublished: p.published,
      dateModified: p.updated || p.published,
      image: `${SITE_ORIGIN}${postShareImageUrl(p)}`,
    })),
  };
  const jsonLd = [blog, breadcrumbs([["Home", `${SITE_ORIGIN}/`], ["Gift guides", url]])];
  const items = POSTS.map(
    (p) => `
			<li style="margin:0 0 20px;"><a href="${url}/${p.slug}" ${LINK_STYLE}>${escapeHtml(p.title)}</a><br/>
			<span style="font-size:14px;color:#8a7a72;">${formatPostDate(p.published)}</span><br/>${escapeHtml(p.description)}</li>`
  ).join("");
  const staticBlock = `
	<div ${STATIC_WRAP}>
		<nav aria-label="Breadcrumb" style="font-size:14px;margin:0 0 16px;"><a href="${SITE_ORIGIN}/" ${LINK_STYLE}>Home</a> › Gift guides</nav>
		<h1 style="font-size:40px;line-height:1.1;margin:0 0 12px;">Gift guides</h1>
		<p>Practical advice for choosing a gift, with picks from the GiftPicker catalog.</p>
		<ul style="padding-left:20px;">${items}
		</ul>
		<p><a href="${SITE_ORIGIN}/quiz" ${LINK_STYLE}>Take the GiftPicker quiz</a> to get gift picks for the person you have in mind.</p>
	</div>`;
  return withPage(html, BLOG_TITLE, blogMetaBlock({ title: BLOG_TITLE, description: BLOG_DESCRIPTION, url, type: "website", jsonLd }), staticBlock);
}

function blogPostHtml(html, post, gifts) {
  const url = `${SITE_ORIGIN}/blog/${post.slug}`;
  const title = postTitleTag(post);
  const modified = post.updated || post.published;
  const image = `${SITE_ORIGIN}${postShareImageUrl(post)}`;
  const hasGifts = post.body.some((b) => b.kind === "gifts");
  const imageAlt = hasGifts ? `${post.title}: a GiftPicker gift guide, with photos of gifts it recommends` : post.title;
  const byId = gifts ? new Map(gifts.map((g) => [g.row_id, g])) : null;
  const live = byId ? new Set(byId.keys()) : null;

  const body = post.body
    .map((b) => {
      if (b.kind === "h2") return `<h2 style="font-size:26px;line-height:1.2;margin:32px 0 8px;">${escapeHtml(b.text)}</h2>`;
      if (b.kind === "p") return `<p>${inlineHtml(b.text, live)}</p>`;
      if (b.kind === "list") { const tag = b.ordered ? "ol" : "ul"; return `<${tag}>${b.items.map((item) => `<li>${inlineHtml(item, live)}</li>`).join("")}</${tag}>`; }
      if (b.kind === "image") return `<img src="${SITE_ORIGIN}${escapeHtml(b.src)}" alt="${escapeHtml(b.alt)}" width="${b.width}" height="${b.height}" loading="lazy" style="max-width:100%;height:auto;border-radius:16px;"/>`;
      // Gift rows need the catalog for names and prices; without it the prose still links each gift.
      const rows = byId ? b.ids.map((id) => byId.get(id)).filter(Boolean) : [];
      if (!rows.length) return "";
      const lis = rows.map((g) => {
        const label = priceLabel(g);
        return `<li><a href="${SITE_ORIGIN}/gift/${escapeHtml(g.row_id)}" ${LINK_STYLE}>${escapeHtml(g.Gift)}</a>${g.Brand ? ` by ${escapeHtml(g.Brand)}` : ""}${label ? `, ${escapeHtml(label)}` : ""}</li>`;
      });
      return `<ul>${lis.join("")}</ul>`;
    })
    .join("\n\t\t\t");

  // The gifts the post links to that are live right now, in reading order.
  const linked = byId
    ? [...new Set(post.body.flatMap((b) => (b.kind === "gifts" ? b.ids : [])))].map((id) => byId.get(id)).filter(Boolean)
    : [];
  const jsonLd = [
    {
      "@type": "BlogPosting",
      "@id": `${url}#article`,
      headline: post.title,
      description: post.description,
      image: post.hero ? [image, `${SITE_ORIGIN}${post.hero.src}-1600.jpg`] : [image],
      datePublished: post.published,
      dateModified: modified,
      author: { "@type": "Organization", name: "GiftPicker", url: `${SITE_ORIGIN}/` },
      publisher: ORG,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      isPartOf: { "@type": "Blog", "@id": `${SITE_ORIGIN}/blog#blog`, name: "GiftPicker gift guides" },
      url,
    },
    breadcrumbs([["Home", `${SITE_ORIGIN}/`], ["Gift guides", `${SITE_ORIGIN}/blog`], [post.title, url]]),
  ];
  if (linked.length) {
    jsonLd.push({
      "@type": "ItemList",
      name: `Gifts in "${post.title}"`,
      numberOfItems: linked.length,
      itemListElement: linked.map((g, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${SITE_ORIGIN}/gift/${g.row_id}`,
        name: g.Brand ? `${g.Gift} by ${g.Brand}` : String(g.Gift),
      })),
    });
  }
  const related = relatedPosts(post)
    .map((p) => `<li><a href="${SITE_ORIGIN}/blog/${p.slug}" ${LINK_STYLE}>${escapeHtml(p.title)}</a></li>`)
    .join("");
  const extra = `
	<meta property="article:published_time" content="${post.published}"/>
	<meta property="article:modified_time" content="${modified}"/>`;
  const staticBlock = `
	<div ${STATIC_WRAP}>
		<nav aria-label="Breadcrumb" style="font-size:14px;margin:0 0 16px;"><a href="${SITE_ORIGIN}/" ${LINK_STYLE}>Home</a> › <a href="${SITE_ORIGIN}/blog" ${LINK_STYLE}>Gift guides</a></nav>
		<article>
			<h1 style="font-size:36px;line-height:1.1;margin:0 0 12px;">${escapeHtml(post.title)}</h1>
			<p style="font-size:14px;color:#8a7a72;">By GiftPicker · <time datetime="${post.published}">${formatPostDate(post.published)}</time>${post.updated && post.updated !== post.published ? ` · Updated <time datetime="${post.updated}">${formatPostDate(post.updated)}</time>` : ""}</p>
			${post.hero ? `<img src="${post.hero.src}-1600.jpg" width="1600" height="900" alt="${escapeHtml(post.hero.alt)}" style="width:100%;height:auto;border-radius:20px;"/>` : ""}
			${post.intro.map((p) => `<p>${inlineHtml(p, live)}</p>`).join("\n\t\t\t")}
			${body}
			<p>${escapeHtml(post.cta)} <a href="${SITE_ORIGIN}/quiz" ${LINK_STYLE}>Take the GiftPicker quiz</a>.</p>
		</article>
		<h2 style="font-size:22px;margin:32px 0 8px;">More gift guides</h2>
		<ul>${related}</ul>
		<p style="font-size:12px;color:#8a7a72;">As an Amazon Associate, GiftPicker earns from qualifying purchases.</p>
	</div>`;
  return withPage(html, title, blogMetaBlock({ title, description: post.description, url, type: "article", image, imageAlt, extra, jsonLd }), staticBlock);
}

async function prerenderBlog(event, response, slug) {
  const post = slug ? findPost(slug) : null;
  // Read the catalog before the body, so nothing can fail after the body is consumed.
  const gifts = post ? await loadGifts(event) : null;
  const html = await response.text();
  let out = html;
  let status = response.status;
  try {
    if (!slug) out = blogIndexHtml(html);
    else if (post) out = blogPostHtml(html, post, gifts);
    else {
      status = 404;
      out = withPage(html, "Article not found · GiftPicker", `\n\t<meta name="robots" content="noindex"/>`);
    }
  } catch (e) {
    out = html;
  }
  return new Response(out, { status, headers: response.headers });
}

/**
 * Fetches GiftSwapper's information page (or its FAQ) from the swap app. No cookies are
 * forwarded (the app's sign-in lives on its own address), and the page's
 * links and assets already point at the app.
 */
async function proxyGiftSwap(request, url, path = "/gift-swap") {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }
  try {
    const upstream = await fetch(`${SWAP_FETCH_ORIGIN}${path}${url.search}`, {
      method: request.method,
      headers: { accept: request.headers.get("accept") ?? "text/html", "user-agent": request.headers.get("user-agent") ?? "" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    const headers = new Headers(upstream.headers);
    headers.delete("set-cookie");
    // GiftSwapper's HSTS covers its subdomains; giftpicker.io keeps its own policy.
    headers.delete("strict-transport-security");
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (e) {
    console.error("gift-swap proxy failed", e && e.message ? e.message : e);
    return new Response("GiftSwapper is unavailable right now. Please try again shortly.", { status: 502 });
  }
}
