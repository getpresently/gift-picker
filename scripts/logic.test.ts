/**
 * Logic checks for the parts of the site that decide what a shopper sees and
 * where a Buy click goes: twins, buy links, the Treat-myself filter, interest
 * credit, answer cleanup, and the blog post data. Run with `npm test` (scripts/test.mjs bundles
 * this file with esbuild and runs it on node:test). Run it before a deploy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatchReasons, foldTwins, rankGifts, scoreGift, twinSeed, twinsOf, type Gift, type RankedGift } from "../src/data/gifts";
import { affiliateUrl, AMAZON_TAG, buyLinks, isAmazonUrl, primaryBuy } from "../src/data/affiliate";
import { QUESTIONS, questionLabel, reconcileAnswers, type Answers } from "../src/data/questions";
import { budgetAtStart, scoringAnswers, sliderStart, typedOccasionCode } from "../src/data/questions";
import { buildGiftShareUrl, decodeAnswers, encodeAnswers, hasShareRef } from "../src/data/share";
import { budgetBand, searchShape } from "../src/data/analytics";
import { pairedGifts, relatedGifts } from "../src/data/related";
import { findPost, formatPostDate, isPendingGift, parseInline, PENDING_GIFTS, postGiftIds, POSTS, postsFeaturing, postShareImage, postTitleTag, relatedPosts, segmentHref } from "../src/data/posts";
import { existsSync, readFileSync } from "node:fs";

function gift(id: string, over: Partial<Gift> = {}): Gift {
  return {
    id,
    name: `Gift ${id}`,
    brand: `Brand ${id}`,
    description: "",
    price: 50,
    priceMax: null,
    priceOpen: false,
    isYourChoice: false,
    billingPeriod: "one-time",
    priceLabel: "$50",
    image: "",
    link: `https://brand-${id}.example.com/p`,
    amazonLink: "",
    ages: ["Adult"],
    types: ["Fun"],
    interests: ["Cooking"],
    primaryInterest: "Cooking",
    relations: ["Friend"],
    occasions: ["Birthday"],
    status: "Live",
    gender: "",
    twinGroup: "",
    ...over,
  };
}

const ranked = (g: Gift, matchScore: number): RankedGift => ({ ...g, matchScore });
const ids = (list: Gift[]) => list.map((g) => g.id);

/* ---------------------------- twinSeed ---------------------------- */

test("twinSeed ignores budget, vibe, occasion, interest order, and an Anyone gender", () => {
  const a: Answers = { recipient: "friend", age: "adult", interests: ["cooking", "home"], budget: 50, vibe: ["fun"], occasion: "bday" };
  const b: Answers = { recipient: "friend", age: "adult", interests: ["home", "cooking"], budget: 200, vibe: ["practical"], occasion: "holi", gender: "any" };
  assert.equal(twinSeed(a), twinSeed(b));
  assert.notEqual(twinSeed(a), twinSeed({ ...a, recipient: "partner" }));
  assert.notEqual(twinSeed(a), twinSeed({ ...a, gender: "her" }));
});

/* ---------------------------- foldTwins --------------------------- */

test("foldTwins keeps one card per group, best match wins, the rest ride along", () => {
  const list = [
    ranked(gift("a", { twinGroup: "speakers" }), 90),
    ranked(gift("x"), 85),
    ranked(gift("b", { twinGroup: "speakers" }), 80),
    ranked(gift("c", { twinGroup: "speakers" }), 70),
  ];
  const out = foldTwins(list, "seed");
  assert.deepEqual(ids(out), ["a", "x"]);
  assert.deepEqual(ids(out[0].twins ?? []), ["b", "c"]);
  assert.equal(list[0].twins, undefined, "input is not mutated");
});

test("foldTwins leaves lists without a full twin group untouched", () => {
  const list = [ranked(gift("a", { twinGroup: "solo" }), 90), ranked(gift("b"), 80)];
  assert.equal(foldTwins(list, "seed"), list);
});

test("foldTwins tie: same seed, same winner; across seeds about 50/50", () => {
  const list = [ranked(gift("a", { twinGroup: "g" }), 80), ranked(gift("b", { twinGroup: "g" }), 80)];
  assert.equal(foldTwins(list, "s1")[0].id, foldTwins(list, "s1")[0].id);
  let aWins = 0;
  for (let i = 0; i < 2000; i++) if (foldTwins(list, `seed-${i}`)[0].id === "a") aWins++;
  assert.ok(aWins > 850 && aWins < 1150, `a won ${aWins} of 2000`);
  // Input order does not change the toss.
  for (let i = 0; i < 50; i++) {
    assert.equal(foldTwins(list, `s${i}`)[0].id, foldTwins([...list].reverse(), `s${i}`)[0].id);
  }
});

test("foldTwins winner takes the group's highest slot", () => {
  // Tied twins with another gift between them: whichever twin wins sits first.
  for (let i = 0; i < 40; i++) {
    const out = foldTwins(
      [ranked(gift("a", { twinGroup: "g" }), 80), ranked(gift("x"), 80), ranked(gift("b", { twinGroup: "g" }), 80)],
      `seed-${i}`,
    );
    assert.equal(out.length, 2);
    assert.ok(out[0].twinGroup === "g", `seed-${i}: top slot went to ${out[0].id}`);
    assert.equal(out[1].id, "x");
  }
});

test("foldTwins passes over reported twins unless every twin is reported", () => {
  const list = [ranked(gift("a", { twinGroup: "g" }), 90), ranked(gift("b", { twinGroup: "g" }), 70)];
  assert.equal(foldTwins(list, "s", new Set(["a"]))[0].id, "b");
  assert.deepEqual(ids(foldTwins(list, "s", new Set(["a"]))[0].twins ?? []), ["a"]);
  assert.equal(foldTwins(list, "s", new Set(["a", "b"]))[0].id, "a");
});

/* ----------------------------- twinsOf ---------------------------- */

test("twinsOf lists the other members, Best Sellers first, then by name", () => {
  const all = [
    gift("a", { twinGroup: "g", name: "Alpha" }),
    gift("b", { twinGroup: "g", name: "Zed", interests: ["Cooking", "Best Sellers"] }),
    gift("c", { twinGroup: "g", name: "Beta" }),
    gift("d", { twinGroup: "other" }),
    gift("e"),
  ];
  assert.deepEqual(ids(twinsOf(all[0], all)), ["b", "c"]);
  assert.deepEqual(twinsOf(all[4], all), []);
});

test("relatedGifts never repeats the gift's twins", () => {
  const all = [gift("a", { twinGroup: "g" }), gift("b", { twinGroup: "g" }), gift("c"), gift("d")];
  assert.ok(!ids(relatedGifts(all[0], all)).includes("b"));
  assert.ok(ids(relatedGifts(all[0], all)).includes("c"));
});

test("a gift made for one occasion is suggested only next to one made for the same occasion", () => {
  const grief = (id: string) => gift(id, { occasions: ["Sympathy"] });
  const all = [gift("sub", { occasions: ["Birthday", "Sympathy"] }), grief("book"), grief("chime"), gift("c")];
  assert.deepEqual(ids(relatedGifts(all[0], all)), ["c"]);
  assert.ok(ids(relatedGifts(all[1], all)).includes("chime"));
});

test("a page that can't earn puts gifts sold on Amazon first when the match is equal", () => {
  const amazonLink = "https://www.amazon.com/dp/B000000001";
  const all = [gift("page"), gift("brandOnly"), gift("onAmazon", { amazonLink })];
  assert.deepEqual(ids(relatedGifts(all[0], all)), ["onAmazon", "brandOnly"]);
  assert.deepEqual(ids(relatedGifts({ ...all[0], amazonLink }, all)), ["brandOnly", "onAmazon"]);
});

test("a page that can't earn shows its Amazon gifts first even when another gift matches better", () => {
  const amazonLink = "https://www.amazon.com/dp/B000000001";
  const page = gift("page", { interests: ["Cooking", "Travel"] });
  const all = [page, gift("better", { interests: ["Cooking", "Travel"] }), gift("onAmazon", { interests: ["Cooking"], amazonLink })];
  assert.deepEqual(ids(relatedGifts(page, all)), ["onAmazon", "better"]);
});

test("Claude Pro's pairs are only live gifts with an Amazon link, in the picked order", () => {
  const amazonLink = "https://www.amazon.com/dp/B000000001";
  const all = [gift("r620"), gift("r1126", { amazonLink }), gift("r847"), gift("r459", { amazonLink })];
  assert.deepEqual(pairedGifts(all[0], all).map((p) => p.gift.id), ["r459", "r1126"]);
  assert.deepEqual(pairedGifts(gift("r1"), all), []);
});

test("typed Baby, misspelled valentines, and holidays in other languages reach their occasion", () => {
  for (const x of ["Baby", "baby gift", " baby "]) assert.equal(typedOccasionCode(x), "baby", x);
  for (const x of ["my baby's birthday", "babysitter thank you"]) assert.notEqual(typedOccasionCode(x), "baby", x);
  for (const x of ["Valintines", "Valentines day"]) assert.equal(typedOccasionCode(x), "anni", x);
  for (const x of ["Saint-Nicolas", "Amigo oculto", "Sinterklaas"]) assert.equal(typedOccasionCode(x), "holi", x);
});

/* ---------------------------- buy links --------------------------- */

test("an Amazon Link is the Amazon button, with no brand button", () => {
  const g = gift("a", { link: "https://www.amazon.com/dp/B0ABCDEFGH", amazonLink: "https://www.amazon.com/dp/B0ZZZZZZZZ" });
  assert.deepEqual(buyLinks(g), { amazon: "https://www.amazon.com/dp/B0ABCDEFGH", brand: "" });
  assert.deepEqual(primaryBuy(g), { url: "https://www.amazon.com/dp/B0ABCDEFGH", destination: "amazon" });
});

test("a brand Link plus an Amazon alt link gives both buttons; the quick Buy goes to Amazon", () => {
  const g = gift("a", { amazonLink: "https://www.amazon.com/dp/B0ABCDEFGH" });
  assert.deepEqual(buyLinks(g), { amazon: "https://www.amazon.com/dp/B0ABCDEFGH", brand: g.link });
  assert.equal(primaryBuy(g).destination, "amazon");
});

test("a brand-only gift buys from the brand", () => {
  const g = gift("a");
  assert.deepEqual(buyLinks(g), { amazon: "", brand: g.link });
  assert.deepEqual(primaryBuy(g), { url: g.link, destination: "brand" });
});

test("Amazon links get the Associates tag, rebuilt as /dp/ASIN", () => {
  assert.equal(AMAZON_TAG, "dalia0f8-20");
  assert.equal(
    affiliateUrl("https://www.amazon.com/Some-Product/dp/b0abcdefgh/ref=sr_1_1?smid=X&linkCode=ll1&tag=old-20"),
    "https://www.amazon.com/dp/B0ABCDEFGH?tag=dalia0f8-20",
  );
  assert.equal(new URL(affiliateUrl("https://www.amazon.com/s?k=mug")).searchParams.get("tag"), "dalia0f8-20");
  assert.equal(affiliateUrl("https://brand.example.com/p"), "https://brand.example.com/p");
  assert.equal(
    affiliateUrl("https://brand.example.com/p?color=020&gclid=abc&utm_source=cj&utm_medium=affiliate&sscid=91k5&irgwc=1&size=7"),
    "https://brand.example.com/p?color=020&size=7",
    "brand links drop ad-click and other affiliates' tracking, and keep product options",
  );
  assert.equal(isAmazonUrl("https://amzn.to/abc"), false);
});

/* ----------------------- Treat myself / labels --------------------- */

test("Treat myself hides gifts made only for someone else", () => {
  const self: Answers = { recipient: "self", interests: ["cooking"], budget: 100 };
  assert.equal(scoreGift(gift("p", { relations: ["Parent"] }), self), -1);
  assert.equal(scoreGift(gift("t", { relations: ["Coworker", "Mentor/Teacher"] }), self), -1);
  assert.equal(scoreGift(gift("g", { relations: ["Grandparent", "Parent"] }), self), -1);
  assert.ok(scoreGift(gift("c", { relations: ["Partner"] }), self) >= 0, "partner-only gifts stay");
  assert.ok(scoreGift(gift("f", { relations: ["Parent", "Friend"] }), self) >= 0);
});

test("Treat myself shows a gift card only when it is tagged Self", () => {
  const self: Answers = { recipient: "self", interests: ["travel"], budget: 200 };
  const store = gift("a", { name: "Apple Gift Card", relations: ["Friend", "Partner"] });
  const stay = gift("b", { name: "Airbnb Stay or Gift Card", relations: ["Friend", "Self"] });
  assert.equal(scoreGift(store, self), -1, "store credit is not a treat you'd buy yourself");
  assert.ok(scoreGift(stay, self) >= 0, "a Self-tagged experience card stays");
  assert.ok(scoreGift(store, { recipient: "friend", interests: ["travel"], budget: 200 }) >= 0, "store cards still show for others");
});

test("a gift tagged only Self never shows for someone else", () => {
  const g = gift("s", { relations: ["Self"] });
  assert.equal(scoreGift(g, { recipient: "friend", interests: ["cooking"] }), -1);
  assert.ok(scoreGift(g, { recipient: "self", interests: ["cooking"] }) >= 0);
});

test("questionLabel speaks to the shopper on Treat myself", () => {
  const interests = QUESTIONS.find((q) => q.id === "interests")!;
  assert.equal(questionLabel(interests, { recipient: "self" }), "What are you into?");
  assert.equal(questionLabel(interests, { recipient: "friend" }), "What are they into?");
});

/* ------------------------- interest credit ------------------------ */

test("a main interest the quiz doesn't offer counts as unassigned (full credit for its tags)", () => {
  const answers: Answers = { recipient: "friend", age: "adult", interests: ["cooking"], budget: 60 };
  const offered = gift("h", { primaryInterest: "Home & Decor", interests: ["Home & Decor", "Cooking"] });
  const unoffered = gift("u", { primaryInterest: "Not A Quiz Interest", interests: ["Not A Quiz Interest", "Cooking"] });
  const primary = gift("c");
  assert.equal(scoreGift(unoffered, answers), scoreGift(primary, answers));
  assert.equal(scoreGift(offered, answers), scoreGift(primary, answers) - 16, "a 2nd tag earns 0.6 of 40");
});

test("interest order matters: 1st tag beats 2nd beats 3rd, and Best Sellers takes no place", () => {
  const answers: Answers = { recipient: "friend", age: "adult", interests: ["cooking"], budget: 60 };
  const score = (interests: string[]) => scoreGift(gift("x", { interests, primaryInterest: interests[0] }), answers);
  const first = score(["Cooking", "Home & Decor", "Travel"]);
  assert.equal(score(["Home & Decor", "Cooking", "Travel"]), first - 16);
  assert.equal(score(["Home & Decor", "Travel", "Cooking"]), first - 24);
  assert.equal(score(["Home & Decor", "Best Sellers", "Cooking"]), first - 16);
  assert.equal(score(["Cooking"]), first, "having more tags never costs a gift credit");
});

test("strong matches stand alone at 10 or more; 6 to 9 are topped up to 10 with the best weaker ones", () => {
  const answers: Answers = { recipient: "friend", age: "adult", interests: ["cooking"], budget: 60, vibe: ["fun"] };
  const strong = (n: number) => Array.from({ length: n }, (_, i) => gift(`s${i}`));
  // Scores 55 to 59: everything fits but the interest.
  const weak = Array.from({ length: 20 }, (_, i) => gift(`w${i}`, { interests: ["Travel"], primaryInterest: "Travel" }));
  const s = scoreGift(weak[0], answers);
  assert.ok(s >= 55 && s < 60, `weak gift scores ${s}`);
  const weakShown = (n: number) => ids(rankGifts([...strong(n), ...weak], answers)).filter((id) => id.startsWith("w")).length;
  assert.equal(weakShown(12), 0);
  assert.equal(weakShown(10), 0);
  assert.equal(weakShown(9), 1);
  assert.equal(weakShown(6), 4);
  assert.equal(weakShown(5), 20, "with 5 or fewer strong ones every fair match shows");
});

test("price leans results lightly: a few points at most, and a tie isn't always won by the pricier gift", () => {
  const wide: Answers = { recipient: "friend", age: "adult", interests: ["cooking"], budget: 500 };
  const gap = scoreGift(gift("a", { price: 450 }), wide) - scoreGift(gift("b", { price: 20 }), wide);
  assert.ok(gap > 0 && gap <= 3, `gap of ${gap}`);
  let pricierFirst = 0;
  for (let i = 0; i < 400; i++) {
    const pair = [gift(`low${i}`, { price: 170 }), gift(`high${i}`, { price: 480 })];
    if (rankGifts(pair, wide)[0].price === 480) pricierFirst++;
  }
  assert.ok(pricierFirst > 220 && pricierFirst < 340, `pricier gift first in ${pricierFirst} of 400 ties`);
});

test("rankGifts returns live, in-budget gifts best first", () => {
  const all = [gift("cheap", { price: 20 }), gift("dead", { status: "Retired" }), gift("over", { price: 500 }), gift("fit", { price: 55 })];
  assert.deepEqual(ids(rankGifts(all, { recipient: "friend", age: "adult", interests: ["cooking"], budget: 60 })), ["fit", "cheap"]);
});

/* ------------------------- answer cleanup ------------------------- */

test("reconcileAnswers drops interests the quiz doesn't offer, or hides for the age", () => {
  assert.deepEqual(reconcileAnswers({ recipient: "friend", age: "adult", interests: ["cooking", "made-up"] }).interests, ["cooking"]);
  assert.deepEqual(reconcileAnswers({ recipient: "friend", age: "baby", interests: ["gaming", "toys"] }).interests, ["toys"]);
  assert.equal(reconcileAnswers({ recipient: "grandparent", age: "adult" }).age, undefined);
});

test("share links round-trip and shed unknown codes", () => {
  const answers: Answers = { recipient: "partner", age: "adult", occasion: "bday", interests: ["cooking", "home"], vibe: ["fun"], budget: 150, budgetMin: 40, gender: "her", amazonOnly: true };
  assert.deepEqual(decodeAnswers(encodeAnswers(answers)), answers);
  assert.ok(encodeAnswers(answers).includes("amz=1"));
  assert.equal(decodeAnswers("r=friend&amz=0")?.amazonOnly, undefined, "only amz=1 turns it on");
  assert.deepEqual(decodeAnswers("r=friend&a=adult&i=cooking,made-up")?.interests, ["cooking"]);
});

test("post links: gift: links go to the gift page, other links stay as written", () => {
  assert.deepEqual(parseInline("See [the mug](gift:r293) or [this guide](/blog/x)."), [
    { text: "See " },
    { text: "the mug", href: "/gift/r293", giftId: "r293" },
    { text: " or " },
    { text: "this guide", href: "/blog/x" },
    { text: "." },
  ]);
  assert.deepEqual(parseInline("No links here"), [{ text: "No links here" }]);
});

test("post dates read as the calendar day in any time zone", () => {
  assert.equal(formatPostDate("2026-10-17"), "October 17, 2026");
  assert.equal(formatPostDate("2027-01-02"), "January 2, 2027");
});

/** Posts about GiftPicker itself, which may name Presently, where it started. */
const STORY_POSTS = new Set(["introducing-giftpicker-2-0"]);

test("blog posts: unique slugs, sheet-style gift IDs, links to real posts, and house style", () => {
  const slugs = POSTS.map((p) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length, "duplicate slug");
  for (const post of POSTS) {
    assert.match(post.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, post.slug);
    assert.match(post.published, /^\d{4}-\d{2}-\d{2}$/, post.slug);
    // Guides show gifts; announcements may show product images instead.
    assert.ok(postGiftIds(post).length > 0 || post.body.some((b) => b.kind === "image"), `${post.slug}: no gifts or images`);
    for (const id of postGiftIds(post)) assert.match(id, /^r\d+$/, `${post.slug}: ${id}`);
    const texts = [post.title, post.description, post.cta, ...post.intro];
    for (const b of post.body) {
      if (b.kind === "list") texts.push(...b.items);
      else if (b.kind !== "gifts" && b.kind !== "image") texts.push(b.text);
    }
    for (const t of texts) {
      assert.ok(!t.includes("\u2014"), `${post.slug}: em-dash in "${t.slice(0, 40)}"`);
      // Gift guides never mention Presently; posts about GiftPicker's own history may (Dalia, 11/23/26).
      if (!STORY_POSTS.has(post.slug)) assert.ok(!/presently/i.test(t), `${post.slug}: mentions Presently`);
      for (const s of parseInline(t)) {
        const blog = s.href?.match(/^\/blog\/(.+)$/);
        if (blog) assert.ok(findPost(blog[1]), `${post.slug}: links to missing post ${blog[1]}`);
      }
    }
  }
});

test("every gift in a post is both a card and a link in the text", () => {
  for (const post of POSTS) {
    const cards = new Set(post.body.flatMap((b) => (b.kind === "gifts" ? b.ids : [])));
    const texts = [...post.intro];
    for (const b of post.body) {
      if (b.kind === "list") texts.push(...b.items);
      else if (b.kind !== "gifts" && b.kind !== "image") texts.push(b.text);
    }
    const linked = new Set(texts.flatMap((t) => parseInline(t).flatMap((s) => (s.giftId ? [s.giftId] : []))));
    for (const id of cards) assert.ok(linked.has(id), `${post.slug}: ${id} has a card but no link in the text`);
    for (const id of linked) assert.ok(cards.has(id), `${post.slug}: ${id} is linked in the text but has no card`);
  }
});

test("posts run newest first, with publish dates no later than their revision", () => {
  for (let i = 1; i < POSTS.length; i++) assert.ok(POSTS[i - 1].published >= POSTS[i].published, "POSTS out of order");
  for (const p of POSTS) if (p.updated) assert.ok(p.published <= p.updated, `${p.slug}: published after updated`);
});

test("a gift link reads as plain text once its gift leaves the site, and stays a link while unknown", () => {
  const [seg] = parseInline("[mug](gift:r293)");
  assert.equal(segmentHref(seg, new Set(["r293"])), "/gift/r293");
  assert.equal(segmentHref(seg, new Set(["r1"])), null);
  assert.equal(segmentHref(seg, null), "/gift/r293");
  assert.equal(segmentHref({ text: "plain" }, null), null);
});

test("Featured in lists every post that recommends a gift, newest first", () => {
  const id = postGiftIds(POSTS.find((p) => postGiftIds(p).length)!)[0];
  const featured = postsFeaturing(id);
  assert.ok(featured.includes(POSTS.find((p) => postGiftIds(p).length)!));
  assert.deepEqual(featured, POSTS.filter((p) => postGiftIds(p).includes(id)));
  assert.deepEqual(postsFeaturing("r0"), []);
});

test("a pending gift links only once the live catalog has it, and every PENDING_GIFTS entry is used by a post", () => {
  const used = new Set(POSTS.flatMap((p) => postGiftIds(p)));
  for (const id of Object.keys(PENDING_GIFTS)) {
    assert.match(id, /^r\d+$/, `${id} should be a sheet ID`);
    assert.ok(used.has(id), `${id} is listed in PENDING_GIFTS but no post uses it`);
  }
  const id = Object.keys(PENDING_GIFTS)[0];
  if (!id) return;
  assert.ok(isPendingGift(id));
  const [seg] = parseInline(`[a gift](gift:${id})`);
  assert.equal(segmentHref(seg, null), null, "unknown catalog: pending stays plain text");
  assert.equal(segmentHref(seg, new Set(["r1"])), null, "not approved yet: plain text");
  assert.equal(segmentHref(seg, new Set([id])), `/gift/${id}`, "approved and live: a link, with no code change");
});

test("SEO basics: short, unique title tags and descriptions; related posts; share images; llms.txt", () => {
  const titles = POSTS.map(postTitleTag);
  const descriptions = POSTS.map((p) => p.description);
  assert.equal(new Set(titles).size, titles.length, "duplicate title tag");
  assert.equal(new Set(descriptions).size, descriptions.length, "duplicate meta description");
  const llms = readFileSync("public/llms.txt", "utf8");
  for (const post of POSTS) {
    const title = postTitleTag(post);
    assert.ok(title.length <= 60, `${post.slug}: title tag is ${title.length} characters: ${title}`);
    assert.ok(post.description.length <= 155, `${post.slug}: description is ${post.description.length} characters`);
    const related = relatedPosts(post);
    assert.ok(related.length >= 2 && related.length <= 3, `${post.slug}: ${related.length} related posts`);
    assert.ok(!related.includes(post), `${post.slug}: links to itself`);
    for (const slug of post.related ?? []) assert.ok(findPost(slug), `${post.slug}: related post ${slug} does not exist`);
    assert.ok(existsSync(`public${postShareImage(post)}`), `${post.slug}: no share image at public${postShareImage(post)} (run scripts/make-share-images.mjs)`);
    assert.ok(llms.includes(`https://giftpicker.io/blog/${post.slug}`), `${post.slug}: missing from public/llms.txt`);
  }
});

test("share events: budget bands, search shape without free text, and the gift link ref", () => {
  assert.deepEqual([10, 49, 50, 99, 100, 249, 250, 500].map(budgetBand), ["under 50", "under 50", "50 to 99", "50 to 99", "100 to 249", "100 to 249", "250 plus", "250 plus"]);
  assert.equal(budgetBand(undefined), undefined);
  const shape = searchShape({ recipient: "friend", age: "adult", occasion: "other", occasionOther: "my cat's birthday", interests: ["books", "music"], budget: 75 });
  assert.deepEqual(shape, { recipient: "friend", occasion: "other", age: "adult", interests_count: 2, budget_band: "50 to 99" });
  assert.ok(!JSON.stringify(shape).includes("cat"), "the typed occasion never goes to GA");
  assert.equal(buildGiftShareUrl("r12"), "/gift/r12?ref=share", "no window in node, so no origin");
  assert.ok(hasShareRef("?ref=share") && hasShareRef("?x=1&ref=share") && !hasShareRef("?ref=producthunt") && !hasShareRef(""));
});

test("Amazon only keeps gifts with an Amazon link (theirs or the alt listing) and drops the rest", () => {
  const onAmazon = gift("1", { link: "https://www.amazon.com/dp/B000000001" });
  const altOnAmazon = gift("2", { amazonLink: "https://www.amazon.com/dp/B000000002" });
  const brandOnly = gift("3");
  const a: Answers = { recipient: "friend", age: "adult", occasion: "bday", interests: ["cooking"], budget: 100 };
  assert.ok(scoreGift(brandOnly, a) >= 0, "without the option every gift can show");
  const amz = { ...a, amazonOnly: true };
  assert.ok(scoreGift(onAmazon, amz) >= 0);
  assert.ok(scoreGift(altOnAmazon, amz) >= 0);
  assert.equal(scoreGift(brandOnly, amz), -1);
  assert.deepEqual(ids(rankGifts([onAmazon, altOnAmazon, brandOnly], amz)).sort(), ["1", "2"]);
});

/* ---------------------- one-occasion gifts ------------------------ */

test("a gift made for one occasion shows only for that occasion", () => {
  const base = { recipient: "friend", age: "adult", interests: ["cooking"], vibe: ["fun"], budget: 100 } as Answers;
  const cases: [string, string][] = [["Get Well", "getwell"], ["New Baby", "baby"], ["Holiday", "holi"], ["Sympathy", "sympathy"]];
  for (const [tag, code] of cases) {
    const g = gift(tag, { occasions: [tag] });
    for (const occasion of ["thank", "bday", "jb", "other", undefined]) assert.equal(scoreGift(g, { ...base, occasion } as Answers), -1, `${tag} for ${occasion}`);
    assert.ok(scoreGift(g, { ...base, occasion: code } as Answers) >= 0, tag);
  }
  assert.ok(scoreGift(gift("b", { occasions: ["Birthday"] }), { ...base, occasion: "holi" }) >= 0, "a lone Birthday tag still suits any general occasion");
  assert.ok(scoreGift(gift("t", { occasions: ["New Baby", "Birthday"] }), { ...base, occasion: "thank" }) >= 0);
});

test("typed grief always means Sympathy, even with a hospital or an illness in it", () => {
  for (const t of ["passed away in the hospital", "her mom died after surgery", "lost his wife, she was sick", "dog died, was sick", "condolences", "loss of a parent", "miscarriage", "first Christmas since her dad passed away"]) {
    assert.equal(typedOccasionCode(t), "sympathy", t);
  }
  assert.equal(typedOccasionCode("lost his job"), "farewell");
  assert.equal(typedOccasionCode("Memorial Day"), null);
  for (const t of ["weight loss of 50 pounds", "loss of 20 lbs", "death by chocolate party"]) assert.notEqual(typedOccasionCode(t), "sympathy", t);
  assert.equal(typedOccasionCode("Day of the Dead"), null);
  for (const t of ["one year in recovery", "sober birthday", "sick of work"]) assert.notEqual(typedOccasionCode(t), "getwell", t);
});

test("typing get well, surgery, or recovery brings up get well gifts", () => {
  for (const t of ["Get well soon", "surgery", "recovering from a broken leg", "in the hospital", "feel better", "broke her leg", "in recovery from surgery"]) assert.equal(typedOccasionCode(t), "getwell", t);
  const a = scoringAnswers({ recipient: "friend", age: "adult", interests: ["gaming"], vibe: ["fun"], budget: 100, occasion: "other", occasionOther: "Get well soon" });
  assert.equal(scoreGift(gift("box", { occasions: ["Get Well"] }), a) - scoreGift(gift("plain", { occasions: ["Thank You"] }), a), 20);
});

/* ------------------------- typed occasions ------------------------ */

test("typed bar or bat mitzvah and farewell occasions map to their hidden occasions", () => {
  for (const t of ["Bar mitzvah", "bat mitzvah", "B'nai Mitzvah", "barmitzvah"]) assert.equal(typedOccasionCode(t), "mitzvah", t);
  for (const t of ["farewell", "layoff parting gift", "last day at work", "leaving my job", "lost his job", "retirement"]) {
    assert.equal(typedOccasionCode(t), "farewell", t);
  }
  assert.equal(typedOccasionCode("new job"), "newjob");
  assert.equal(typedOccasionCode("Christmas"), "holi");
  assert.equal(typedOccasionCode("my cat's birthday"), null);
});

test("a hidden occasion lifts its hand-tagged gifts whatever the interests, and scores the rest as its fallback", () => {
  const answers = scoringAnswers({ recipient: "friend", age: "teen", interests: ["gaming"], vibe: ["sentimental"], budget: 150, occasion: "other", occasionOther: "Bar mitzvah" });
  const keepsake = { ages: ["Teenager"], interests: ["Home & Decor"], primaryInterest: "Home & Decor", types: ["Sentimental"], price: 100 };
  const cup = gift("cup", { ...keepsake, occasions: ["Wedding", "Bar/Bat Mitzvah"] });
  const untagged = gift("plain", { ...keepsake, occasions: ["Wedding"] });
  assert.equal(scoreGift(cup, answers), scoreGift(untagged, answers) + 20);
  const birthdayGift = gift("bday", { ages: ["Teenager"], interests: ["Gaming"], primaryInterest: "Gaming", occasions: ["Birthday"] });
  assert.equal(scoreGift(birthdayGift, answers), scoreGift(birthdayGift, { ...answers, occasion: "bday" }));
});

test("age and relation tags match exactly: Adult-only (21+) gifts skip 18 to 25, Parent is not Grandparent", () => {
  const wine = gift("wine", { ages: ["Adult", "Senior"], interests: ["Food & Drinks"], primaryInterest: "Food & Drinks" });
  const youngAdult = { recipient: "friend", age: "twenty", interests: ["food"], vibe: ["fun"], budget: 120 } as Answers;
  assert.equal(scoreGift(wine, youngAdult), -1);
  assert.ok(scoreGift(wine, { ...youngAdult, age: "adult" }) >= 0);
  const forParent = gift("p", { ages: ["Senior"], relations: ["Parent"] });
  const forGrandparent = gift("g", { ages: ["Senior"], relations: ["Grandparent"] });
  const grandparent = { recipient: "grandparent", interests: ["cooking"], vibe: ["fun"], budget: 120 } as Answers;
  assert.equal(scoreGift(forGrandparent, grandparent) - scoreGift(forParent, grandparent), 25);
  // No age picked: a parent's gift tagged Adult only is still allowed (Young Adult is denied, Adult is not).
  assert.ok(scoreGift(gift("a", { ages: ["Adult"], relations: ["Parent"] }), { recipient: "parent", interests: ["cooking"], budget: 120 } as Answers) >= 0);
});

test("Wedding shows only Wedding-tagged gifts, typed or picked", () => {
  const card = gift("card", { price: 120, occasions: ["Birthday", "Housewarming"] });
  const registry = gift("pan", { price: 120, occasions: ["Birthday", "Wedding"] });
  const picked = { recipient: "friend", age: "adult", occasion: "wed", interests: ["cooking"], vibe: ["practical"], budget: 250, budgetMin: 75 } as Answers;
  assert.equal(scoreGift(card, picked), -1);
  assert.ok(scoreGift(registry, picked) >= 0);
  const typed = scoringAnswers({ ...picked, occasion: "other", occasionOther: "Bridal shower" });
  assert.equal(scoreGift(card, typed), -1);
});

test("typed occasions map to the built-in ones, most specific first", () => {
  const cases: [string, string | null][] = [
    ["wedding", "wed"], ["Bridal shower", "wed"], ["engagement party", "wed"], ["our wedding anniversary", "anni"],
    ["Valentine's Day", "anni"], ["Weihnachten", "holi"], ["Navidad", "holi"], ["Mother's Day", "appreciate"], ["fathers day", "appreciate"], ["job well done", "appreciate"],
    ["work anniversary", "appreciate"], ["baby shower", "baby"], ["got a promotion", "newjob"], ["graduation", null],
  ];
  for (const [t, code] of cases) assert.equal(typedOccasionCode(t), code, t);
});

test("the budget starts higher for Wedding and Anniversary and follows a changed occasion", () => {
  const q = QUESTIONS.find((x) => x.id === "budget");
  assert.ok(q && q.type === "slider");
  if (!q || q.type !== "slider") return;
  assert.deepEqual(sliderStart(q, { occasion: "wed" } as Answers), { min: 75, max: 250 });
  assert.deepEqual(sliderStart(q, { occasion: "anni" } as Answers), { min: 50, max: 200 });
  assert.deepEqual(sliderStart(q, { occasion: "other", occasionOther: "our wedding" } as Answers), { min: 75, max: 250 });
  assert.deepEqual(sliderStart(q, { occasion: "bday" } as Answers), { min: 20, max: 120 });
  assert.equal(budgetAtStart({ occasion: "wed", budget: 250, budgetMin: 75 } as Answers), true);
  assert.equal(budgetAtStart({ occasion: "wed", budget: 300, budgetMin: 75 } as Answers), false);
});

test("the budget line in Why we picked this only shows when the price is inside the budget", () => {
  const answers = { recipient: "friend", budget: 250, budgetMin: 75 } as Answers;
  const has = (g: Gift) => buildMatchReasons(g, answers).some((b) => b.includes("budget"));
  assert.equal(has(gift("in", { price: 120 })), true);
  assert.equal(has(gift("over", { price: 275 })), false);
  assert.equal(has(gift("under", { price: 69 })), false);
  assert.equal(has(gift("range", { price: 25, priceMax: 500 })), true);
});
