import { buyLinks } from "./affiliate";
import { QUESTIONS, type Answers } from "./questions";
import { buildSimilarity, productType } from "./similarity";

/**
 * Clean, code-side Gift model.
 *
 * The underlying Google Sheet uses different naming (Gift, PhotoAddress, etc.).
 * The adapter in src/data/giftsApi.ts maps those into these clean field names;
 * the rest of the codebase only sees this shape.
 */
export type BillingPeriod = "one-time" | "monthly" | "weekly";

export type Gift = {
  id: string;
  name: string;
  brand: string;
  description: string;
  /** Lower-bound numeric price (0 when isYourChoice). */
  price: number;
  /** Upper-bound numeric price when the DB has a range; null otherwise. */
  priceMax: number | null;
  /** True when DB PriceMax === "open", display as "$X+". */
  priceOpen: boolean;
  /** True when Price === "Your choice" (gift card style, matches any budget). */
  isYourChoice: boolean;
  billingPeriod: BillingPeriod;
  /** Pre-formatted display string ("$58–$295", "$16/mo", "Your choice", etc.). */
  priceLabel: string;
  image: string;
  link: string;
  /** Optional secondary purchase link, surfaces a "Buy on Amazon" CTA when set. */
  amazonLink: string;
  ages: string[];
  types: string[];
  interests: string[];
  /**
   * The one interest that says what the gift is (sheet column "Primary
   * interest"). Matching it earns full interest credit; matching only one of
   * the other tags earns less by its place in the list (LATER_INTEREST_WEIGHTS). "" until assigned.
   */
  primaryInterest: string;
  relations: string[];
  occasions: string[];
  status: string;
  /** "" means the gift suits anyone; only clearly gendered products are tagged. */
  gender: "" | "men" | "women";
  /**
   * Twins: near-identical gifts from different brands at about the same
   * price (Bose vs Sony headphones) share a short kebab-case name here
   * (sheet column "Twin group", e.g. "over-ear-headphones"). "" for most gifts.
   */
  twinGroup: string;
};

/**
 * A gift with its computed match score attached (0 to 100). `twins` holds the
 * gifts from its twin group that foldTwins took out of the results.
 */
export type RankedGift = Gift & { matchScore: number; twins?: RankedGift[] };

/* ------------------------------------------------------------------ *
 * Quiz-answer code -> the label strings expected in the sheet column.
 * Each code maps to a list of candidate strings; a gift matches if ANY
 * candidate is found (case- & punctuation-insensitive) in its column.
 * ------------------------------------------------------------------ */

// Sheet vocabulary (Baby / Child / Teenager / Young Adult / Adult /
// Senior). Quiz now splits Baby and Child as separate tiers.
export const AGE_LABELS: Record<NonNullable<Answers["age"]>, string[]> = {
  baby:   ["Baby"],
  kid:    ["Child"],
  teen:   ["Teenager"],
  twenty: ["Young Adult"],
  adult:  ["Adult"],
  senior: ["Senior"],
};

export const INTEREST_LABELS: Record<string, string[]> = {
  best: ["Best Sellers", "Best Seller"],
  apparel: ["Apparel & Accessories"],
  books: ["Books & Reading"],
  cooking: ["Cooking"],
  creative: ["Creativity"],
  exp: ["Experiences"],
  fitness: ["Fitness"],
  food: ["Food & Drinks", "Food & Beverage"],
  gaming: ["Gaming"],
  garden: ["Gardening & Plants"],
  wellness: ["Health & Wellness"],
  home: ["Home & Decor", "Decor"],
  learn: ["Learning"],
  music: ["Music"],
  outdoors: ["Nature & Outdoors"],
  organize: ["Organization"],
  personal: ["Personalization"],
  pets: ["Pets"],
  rest: ["Rest & Relaxation"],
  seasonal: ["Seasonal Gifts"],
  selfcare: ["Self-Care & Beauty"],
  sports: ["Sports"],
  sustain: ["Sustainability"],
  tech: ["Tech & Electronics", "Tech"],
  toys: ["Toys & Games"],
  travel: ["Travel"],
};

// Sheet vocabulary: Fun / Practical / Sentimental / Luxurious.
// (Adventurous was retired and merged into Fun upstream.)
export const VIBE_LABELS: Record<string, string[]> = {
  fun:         ["Fun"],
  practical:   ["Practical"],
  sentimental: ["Sentimental"],
  luxurious:   ["Luxurious"],
};

// Sheet vocabulary: Partner / Parent / Grandparent / Sibling / Friend /
// Coworker / Mentor (sheet column literally reads "Mentor/Teacher", that
// string was not remapped in the 2026-05-24 migration).
export const RECIPIENT_LABELS: Record<string, string[]> = {
  partner:     ["Partner"],
  parent:      ["Parent"],
  grandparent: ["Grandparent"],
  friend:      ["Friend"],
  sibling:     ["Sibling"],
  coworker:    ["Coworker"],
  mentor:      ["Mentor/Teacher"],
  self:        [], // matches any relation (handled specially in score)
  // "Child" covers any kid in the shopper's life (their own, a niece or
  // nephew, a grandkid) at any age. Kids' gifts are tagged Friend and
  // Sibling by convention, so it matches those; the age answer does the rest.
  child:       ["Friend", "Sibling"],
};

/**
 * Ages a recipient *cannot* plausibly be. Used to hard-exclude gifts whose
 * age tag is incompatible with the chosen recipient, e.g. a "Chess for
 * Kids" tagged Age="Child" should not appear when shopping for a
 * grandparent, even if interests overlap. Activated only when the user
 * didn't pick an age explicitly (in which case the explicit choice rules).
 */
export const RECIPIENT_EXCLUDED_AGES: Record<string, string[]> = {
  // Your partner can be any age except a literal kid.
  partner: ["Baby", "Child"],
  // Your parent is at least an adult.
  parent: ["Baby", "Child", "Teenager", "Young Adult"],
  // Grandparents are seniors, the age question is skipped in the UI.
  grandparent: ["Baby", "Child", "Teenager", "Young Adult", "Adult"],
  // Coworkers and mentor-figures are at least young adults.
  coworker: ["Baby", "Child", "Teenager"],
  mentor: ["Baby", "Child", "Teenager"],
  // The user filling out the quiz isn't shopping for a literal child for
  // themselves. (They could be a teen, though, so don't exclude that.)
  self: ["Baby", "Child"],
  // Friends and siblings can be any age; a kid in your life is 17 or younger.
  friend: [],
  sibling: [],
  child: ["Young Adult", "Adult", "Senior"],
};

export const OCCASION_LABELS: Record<string, string> = {
  bday: "Birthday",
  anni: "Anniversary",
  holi: "Holiday",
  wed: "Wedding",
  jb: "Just Because",
  baby: "New Baby",
  housewarm: "Housewarming",
  appreciate: "Appreciation",
  thank: "Thank You",
  newjob: "New Job",
  sympathy: "Sympathy",
  // Hidden occasions (no quiz tile; see HIDDEN_OCCASIONS).
  mitzvah: "Bar/Bat Mitzvah",
  farewell: "Farewell",
  getwell: "Get Well",
};

/**
 * Occasions that make a gift wrong for any other one. A gift whose only
 * occasion tag is one of these (a grief book, a diaper subscription, an advent
 * calendar, a get well box) shows only for that occasion.
 */
const ONE_OCCASION_TAGS = ["Sympathy", "Get Well", "New Baby", "Holiday", "Farewell", "Bar/Bat Mitzvah"];

/** True for a gift whose only occasion tag is one that rules out every other occasion. */
export function isOneOccasionGift(gift: Gift): boolean {
  return gift.occasions.length === 1 && exactCount(ONE_OCCASION_TAGS, gift.occasions) > 0;
}

/* ------------------------------------------------------------------ *
 * Budget tiers, used only for scoring (gift catalog stores numeric Price now).
 * The user's slider value AND the gift's annualized lower-bound price both
 * map into one of these four tiers; tier-distance determines the score.
 * ------------------------------------------------------------------ */

/** Map a numeric dollar amount to its tier index (0 = Under $50 … 3 = Over $250). */
export function budgetTierIndex(amount: number): number {
  if (amount < 50) return 0;
  if (amount < 100) return 1;
  if (amount < 250) return 2;
  return 3;
}

/* ------------------------------------------------------------------ *
 * Tolerant string matching: lowercase + strip everything non-alphanumeric.
 * ------------------------------------------------------------------ */

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function tolerantIncludes(haystack: string[], candidate: string): boolean {
  if (!candidate || !haystack.length) return false;
  const nc = normalize(candidate);
  if (!nc) return false;
  return haystack.some((h) => {
    const nh = normalize(h);
    return nh === nc || nh.includes(nc) || nc.includes(nh);
  });
}

/**
 * Exact count for the closed Age and Relation vocabularies. A substring
 * match there is wrong: "Young Adult" contains "Adult" and "Grandparent"
 * contains "Parent", so a gift tagged Adult only (21+, like a wine club)
 * would reach 18 to 25 searches and every Parent tag would count as
 * Grandparent.
 */
function exactCount(haystack: string[], candidates: string[]): number {
  const have = new Set(haystack.map(normalize));
  return candidates.filter((c) => have.has(normalize(c))).length;
}

function matchCount(haystack: string[], candidates: string[]): number {
  let hits = 0;
  for (const c of candidates) {
    if (tolerantIncludes(haystack, c)) hits++;
  }
  return hits;
}

/* ------------------------------------------------------------------ *
 * Score components, totals to ~95 pts, plus an Occasion adjustment of
 * +10 to −15 applied last. Score is clamped to [0, 100].
 *
 *   Relation 25  ·  Age 10  ·  Budget 10  ·  Interests 40  ·  Vibe 10
 *
 * Interests is intentionally the dominant signal: a user picking
 * "Fitness" should see fitness gifts, not just any gift that fits
 * their recipient + age bracket. The occasion bonus is scaled by interest
 * coverage (see scoreOccasionAdjustment) so it can't undo that: a gift
 * matching more of the picked interests ranks higher unless it lacks the
 * recipient or age tag, runs over budget, takes an occasion penalty, or
 * misses both the vibe and the occasion tag.
 * ------------------------------------------------------------------ */

/**
 * Sheet labels (normalized) of the interests the quiz offers. A primary
 * outside them (a new interest tagged before its quiz option launches) can
 * never be picked, so the gift counts as having no primary and its other tags
 * earn full credit instead of half.
 */
const OFFERED_PRIMARIES = new Set(
  QUESTIONS.flatMap((q) => (q.id === "interests" && q.type === "multi" ? q.options : []))
    .flatMap((o) => INTEREST_LABELS[o.v] ?? [])
    .map(normalize),
);

/**
 * Credit for a pick that matches one of the gift's other interest tags, by
 * its place in the sheet's Interests list (most relevant first): 2nd, 3rd,
 * then 4th and later. A sci-fi novel tagged "Books & Reading, Tech &
 * Electronics" is a book first, so it earns 1 from a books pick and 0.6 from
 * a tech pick.
 */
const LATER_INTEREST_WEIGHTS = [0.6, 0.4, 0.3];

/** "Best Sellers" flags popularity, so it isn't a place in the interest order. */
const BEST_SELLER_TAG = /^\s*best sellers?\s*$/i;

/**
 * Weighted count of the user's picked interests the gift matches. A pick
 * that matches the gift's primary interest counts 1; a pick that matches
 * only a later tag counts less the further down the list it sits
 * (LATER_INTEREST_WEIGHTS), so a beanie tagged Self-Care & Beauty no longer
 * ranks like a real self-care gift. How many tags a gift has never changes
 * its credit, only where the picked one sits. "Best Sellers" is a popularity flag rather than a category, so it counts in
 * full and takes no place in the order, and gifts with no primary assigned
 * yet (or one the quiz doesn't offer) count every tag in full.
 */
function interestMatchCount(gift: Gift, answers: Answers): number {
  const picks = answers.interests ?? [];
  const primary = gift.primaryInterest && OFFERED_PRIMARIES.has(normalize(gift.primaryInterest)) ? [gift.primaryInterest] : [];
  const later = gift.interests.filter((i) => !primary.some((p) => normalize(p) === normalize(i)) && !BEST_SELLER_TAG.test(i));
  let hits = 0;
  for (const v of picks) {
    const labels = INTEREST_LABELS[v] ?? [];
    if (primary.length && matchCount(primary, labels) > 0) hits += 1;
    else if (matchCount(gift.interests, labels) > 0) {
      const place = later.findIndex((i) => matchCount([i], labels) > 0);
      hits += !primary.length || v === "best" ? 1 : LATER_INTEREST_WEIGHTS[Math.min(Math.max(place, 0), LATER_INTEREST_WEIGHTS.length - 1)];
    }
  }
  return hits;
}

/** A gift tagged only Self is something people buy for themselves. */
const isSelfOnly = (gift: Gift) =>
  gift.relations.length > 0 && gift.relations.every((r) => tolerantIncludes([r], "Self"));

/**
 * A gift tagged only for a parent, grandparent, coworker, or teacher (a "Dad,
 * tell me your story" journal) is made for someone else, so "Treat myself"
 * never shows it. Partner-only gifts stay: a couples game suits yourself too.
 */
const FOR_OTHERS_ONLY = ["parent", "grandparent", "coworker", "mentor"].flatMap((r) => RECIPIENT_LABELS[r]);
const isForOthersOnly = (gift: Gift) =>
  gift.relations.length > 0 && gift.relations.every((r) => tolerantIncludes(FOR_OTHERS_ONLY, r));

/**
 * A gift card is store credit unless its Relation tags include Self. "Treat
 * myself" only shows the Self-tagged ones, which read as booking a treat for
 * yourself ("Airbnb Stay or Gift Card", a facial), never an Apple or
 * Lululemon card you'd just spend on yourself (Dalia 11/18/26).
 */
const isGiftCard = (gift: Gift) => /\bgift card\b/i.test(gift.name);
const isTaggedSelf = (gift: Gift) => gift.relations.some((r) => tolerantIncludes([r], "Self"));

function scoreRelation(gift: Gift, answers: Answers): number {
  if (!answers.recipient) return 0;
  if (answers.recipient === "self") {
    // "Treat myself", matches any gift that has any Relation tag at all
    return gift.relations.length > 0 ? 25 : 0;
  }
  const wanted = RECIPIENT_LABELS[answers.recipient] ?? [];
  if (!wanted.length) return 0;
  return exactCount(gift.relations, wanted) > 0 ? 25 : 0;
}

function scoreAge(gift: Gift, answers: Answers): number {
  const wanted = new Set<string>();
  if (answers.age) {
    for (const lbl of AGE_LABELS[answers.age]) wanted.add(lbl);
  }
  // "New baby" occasion also implies a baby-relevant Age tag is a match
  // (e.g. shopping a New Baby gift for a friend should surface gifts
  // tagged Age=Baby even though the friend isn't tagged Baby).
  if (answers.occasion === "baby") {
    wanted.add("Baby");
  }
  if (!wanted.size) return 0;
  return exactCount(gift.ages, [...wanted]) > 0 ? 10 : 0;
}

function scoreBudget(gift: Gift, answers: Answers): number {
  if (typeof answers.budget !== "number") return 0;
  // Gift Card "Your choice" fits any budget, full points.
  if (gift.isYourChoice) return 10;
  if (gift.price <= 0) return 0;

  // Both ends of the budget are fuzzy by 10%; the hard limits live in
  // scoreGift. Within the fuzz on either side (a little over the ceiling,
  // or topping out a little under the floor) → partial 5 pts.
  if (gift.price > answers.budget) return 5;
  if (
    typeof answers.budgetMin === "number" &&
    !gift.priceOpen &&
    Math.max(gift.price, gift.priceMax ?? 0) < answers.budgetMin
  ) {
    return 5;
  }
  // Inside the range, points follow how much of the budget the gift uses
  // (a range counts its top, capped at the budget): a third or more → 10,
  // a sixth to a third → 9, less → 7. Kept light on purpose: a wide budget
  // doesn't mean the shopper wants to spend more (Dalia, 12/28/26).
  if (gift.priceOpen) return 10;
  const share = Math.min(Math.max(gift.price, gift.priceMax ?? 0), answers.budget) / answers.budget;
  if (share >= 1 / 3) return 10;
  if (share >= 1 / 6) return 9;
  return 7;
}

/** Interest coverage (hits / picks) pro-rated to 40 pts max, the dominant signal. */
function scoreInterests(coverage: number): number {
  return Math.round(coverage * 40);
}

function scoreVibe(gift: Gift, answers: Answers): number {
  if (answers.occasion === "sympathy") return 0; // the vibe question is skipped for sympathy
  const userPicks = answers.vibe ?? [];
  if (!userPicks.length) return 0;
  let hits = 0;
  for (const v of userPicks) {
    const labels = VIBE_LABELS[v] ?? [];
    if (matchCount(gift.types, labels) > 0) hits++;
  }
  if (!hits) return 0;
  return Math.round((hits / userPicks.length) * 10);
}

/**
 * Occasion adjustment, only applied when the gift is tagged for the user's
 * occasion in the Occasions column. Occasions with their own rule (per the
 * spec, see Question 2's README) earn a bonus and/or a penalty from it;
 * every other occasion (Birthday, Housewarming, Appreciation, Thank You,
 * and any label added to OCCASION_LABELS later) earns a flat +10 for the
 * explicit tag match, so the curator's occasion tags always count.
 *
 * The bonus is multiplied by `coverage`, the share of the user's picked
 * interests the gift matches: a gift matching 1 of 3 interests gets a third
 * of it, one matching none gets nothing. Occasion fit then refines the
 * order among gifts that suit what the recipient is into, without lifting
 * a weaker interest match over a stronger one or pulling unrelated gifts
 * into the results. Penalties apply in full, since they mark gifts the
 * spec calls a poor fit for the occasion. Returns integer points.
 *
 * When the user picked the free-text "Other" occasion (occasion === "other"),
 * OCCASION_LABELS doesn't have a match → this returns 0 and the algorithm
 * silently bypasses all occasion-based scoring. Typed occasions that match
 * TYPED_OCCASION_ALIASES are scored as that occasion instead, including the
 * hidden ones below ("Bar Mitzvah" -> Bar/Bat Mitzvah).
 */
const BROAD_OCCASIONS = ["Birthday", "Holiday", "Just Because"];

/**
 * Occasions with no quiz tile, reached only by typing them under Other
 * (TYPED_OCCASION_ALIASES in questions.ts). A gift hand-tagged with the
 * label gets the full bonus whatever interests were picked, so a few
 * occasion classics (a kiddush cup for a bar mitzvah) can lead the list;
 * every other gift is scored as the fallback occasion.
 */
const HIDDEN_OCCASIONS: Record<string, { bonus: number; fallback: string }> = {
  mitzvah: { bonus: 20, fallback: "bday" },
  farewell: { bonus: 20, fallback: "thank" },
  getwell: { bonus: 20, fallback: "jb" },
};

function scoreOccasionAdjustment(gift: Gift, answers: Answers, coverage: number): number {
  const occLabel = answers.occasion ? OCCASION_LABELS[answers.occasion] : undefined;
  if (!occLabel) return 0;
  const hidden = HIDDEN_OCCASIONS[answers.occasion as string];
  if (hidden) {
    if (tolerantIncludes(gift.occasions, occLabel)) return hidden.bonus;
    return scoreOccasionAdjustment(gift, { ...answers, occasion: hidden.fallback }, coverage);
  }
  // If the gift isn't tagged for this occasion (column empty or doesn't include
  // the user's pick), skip occasion scoring for this gift entirely. Birthday,
  // Holiday, and Just Because suit nearly any gift, so a gift tagged for any
  // of the three counts for all of them; a missing tag on a general gift (a
  // personalized cutting board without "Birthday") no longer costs points.
  const broad = BROAD_OCCASIONS.includes(occLabel) && BROAD_OCCASIONS.some((o) => tolerantIncludes(gift.occasions, o));
  if (!broad && !tolerantIncludes(gift.occasions, occLabel)) return 0;
  const { bonus, penalty } = occasionRule(gift, answers, occLabel);
  return Math.round(bonus * coverage) - penalty;
}

/** Per-occasion bonus (before coverage scaling) and penalty, both as positive points. */
function occasionRule(gift: Gift, answers: Answers, occLabel: string): { bonus: number; penalty: number } {
  switch (occLabel) {
    case "Anniversary": {
      // +10 if gift.types includes Sentimental or Luxurious
      // −10 if gift.types contains ONLY Practical/Fun (nothing else)
      const hasSentLux = gift.types.some(
        (t) => tolerantIncludes([t], "Sentimental") || tolerantIncludes([t], "Luxurious"),
      );
      if (hasSentLux) return { bonus: 10, penalty: 0 };
      const onlyPracFun =
        gift.types.length > 0 &&
        gift.types.every((t) => tolerantIncludes([t], "Practical") || tolerantIncludes([t], "Fun"));
      return { bonus: 0, penalty: onlyPracFun ? 10 : 0 };
    }
    case "Holiday": {
      // +10 if gift.relations matches the user's recipient
      let fits = false;
      if (answers.recipient === "self") fits = gift.relations.length > 0;
      else if (answers.recipient) fits = exactCount(gift.relations, RECIPIENT_LABELS[answers.recipient] ?? []) > 0;
      return { bonus: fits ? 10 : 0, penalty: 0 };
    }
    case "Wedding": {
      // +10 if gift.interests has Home & Decor / Experiences / Personalization
      // −15 if gift.interests has Gaming / Tech & Electronics / Fitness
      const positive = ["Home & Decor", "Experiences", "Personalization"];
      const negative = ["Gaming", "Tech & Electronics", "Fitness"];
      return {
        bonus: positive.some((p) => tolerantIncludes(gift.interests, p)) ? 10 : 0,
        penalty: negative.some((p) => tolerantIncludes(gift.interests, p)) ? 15 : 0,
      };
    }
    case "Just Because": {
      // +10 if gift.types includes Fun; −5 if gift.types includes Luxurious
      return {
        bonus: tolerantIncludes(gift.types, "Fun") ? 10 : 0,
        penalty: tolerantIncludes(gift.types, "Luxurious") ? 5 : 0,
      };
    }
    case "New Baby": {
      // +10 for the explicit tag. No penalty for gifts without a baby age
      // tag: those are curated for the new parents themselves (a hospital
      // bag, a meal delivery), which is exactly what the tag is for.
      return { bonus: 10, penalty: 0 };
    }
    default:
      // Birthday, Housewarming, Appreciation, Thank You, and any newer occasion:
      // the explicit tag match itself is the signal. For Birthday this is the
      // old "+10 when interests match", now proportional to how well they match.
      return { bonus: 10, penalty: 0 };
  }
}

/**
 * Multiplier on the user's stated budget at which we hard-exclude a gift.
 * 1.10× = "strict budget with a 10% fuzz", $120 budget allows up to $132.
 * Applies to raw price; subscription amounts are evaluated at their
 * displayed periodic rate (a $49/mo gift counts as $49 vs the budget).
 */
const BUDGET_CAP_MULTIPLIER = 1.1;

/**
 * Total 0–100 score for one gift. Returns -1 when the gift is excluded
 * outright; the caller drops those before ranking.
 *
 * Hard exclusions:
 *   - status !== "Live"
 *   - Over budget by more than 10% (price > budget × 1.10)
 *   - Age mismatch when both sides specify (user picked an age AND gift
 *     has explicit age tags that don't overlap) OR the recipient implies
 *     an age the gift doesn't cover (e.g. grandparent → no Child gifts)
 *
 * Weighted score (higher is better):
 *   - Relation match     25 (binary)
 *   - Age bracket match  10 (binary; "New baby" occasion implies baby tag)
 *   - Budget             10 at-or-under · 5 within +10% · 0 otherwise
 *                          (raw price; $49/mo is treated like one-shot $49)
 *   - Interests          0–40 (pro-rated by hits/picks; dominant signal)
 *   - Vibe / Type        0–10 (pro-rated)
 *   - Occasion adjust    bonus up to +10 scaled by interest coverage, minus
 *                        a penalty of 0 / 5 / 10 / 15 (applied last, per
 *                        occasion table; total clamped to [0, 100])
 */
export function scoreGift(gift: Gift, answers: Answers): number {
  // Hard filter: only Live gifts get scored
  if (gift.status && gift.status.trim() !== "Live") return -1;
  // Optional "For him / For her" refinement: hide gifts made for the other gender.
  if (answers.gender === "him" && gift.gender === "women") return -1;
  if (answers.gender === "her" && gift.gender === "men") return -1;
  // Optional "Amazon only" refinement, for shoppers who need it soon.
  if (answers.amazonOnly && !buyLinks(gift).amazon) return -1;

  // Hard filter: way over budget. Skip for "Your choice" gift cards.
  if (
    typeof answers.budget === "number" &&
    !gift.isYourChoice &&
    gift.price > 0 &&
    gift.price > answers.budget * BUDGET_CAP_MULTIPLIER
  ) {
    return -1;
  }

  // Hard filter: under the budget floor. A gift qualifies when its price, or
  // the top of its range, reaches the floor (with the same 10% fuzz, applied
  // downward). Gift cards and open-ended prices always qualify.
  if (
    typeof answers.budgetMin === "number" &&
    !gift.isYourChoice &&
    !gift.priceOpen &&
    gift.price > 0 &&
    Math.max(gift.price, gift.priceMax ?? 0) < answers.budgetMin / BUDGET_CAP_MULTIPLIER
  ) {
    return -1;
  }

  // Hard filter: Sympathy shows only gifts hand-tagged for it.
  if (answers.occasion === "sympathy" && !tolerantIncludes(gift.occasions, "Sympathy")) return -1;

  // Hard filter: a gift made for one occasion never shows as a thank you or a
  // birthday present (Dalia, 12/22/26).
  if (isOneOccasionGift(gift) && exactCount(gift.occasions, [OCCASION_LABELS[answers.occasion ?? ""] ?? ""]) === 0) return -1;

  // Hard filter: Wedding shows only gifts hand-tagged for it, so a guest sees
  // registry-style gifts for the couple, never a snack box or a grocery gift
  // card (Dalia, 11/23).
  if (answers.occasion === "wed" && !tolerantIncludes(gift.occasions, "Wedding")) return -1;

  // Hard filter: a gift tagged only Self is for treating yourself, never
  // for someone else.
  if (answers.recipient && answers.recipient !== "self" && isSelfOnly(gift)) return -1;
  if (answers.recipient === "self" && isForOthersOnly(gift)) return -1;
  if (answers.recipient === "self" && isGiftCard(gift) && !isTaggedSelf(gift)) return -1;

  // Hard filter: age tags both specified, no overlap.
  if (gift.ages.length > 0) {
    if (answers.age) {
      // Explicit user age choice, gift must match one of the allowed labels.
      const wantedAges = new Set<string>(AGE_LABELS[answers.age]);
      if (answers.occasion === "baby") wantedAges.add("Baby");
      if (exactCount(gift.ages, [...wantedAges]) === 0) return -1;
    } else if (answers.recipient && RECIPIENT_EXCLUDED_AGES[answers.recipient]?.length) {
      // No explicit age but the recipient implies one (e.g. grandparent =
      // Senior; partner != kid). Exclude when every gift age tag is on
      // the recipient's denied list.
      const denied = RECIPIENT_EXCLUDED_AGES[answers.recipient];
      const allDenied = gift.ages.every((ageTag) => exactCount(denied, [ageTag]) > 0);
      if (allDenied) return -1;
    }
  }

  const picks = answers.interests?.length ?? 0;
  const coverage = picks ? interestMatchCount(gift, answers) / picks : 0;

  const base =
    scoreRelation(gift, answers) +
    scoreAge(gift, answers) +
    scoreBudget(gift, answers) +
    scoreInterests(coverage) +
    scoreVibe(gift, answers);

  // With no interests picked (possible from the Refine panel) there is
  // nothing to scale the occasion bonus by, so it applies in full.
  const occAdj = scoreOccasionAdjustment(gift, answers, picks ? coverage : 1);
  const total = base + occAdj;
  return Math.max(0, Math.min(100, total));
}

/* ------------------------------------------------------------------ *
 * Tiebreakers for equal scores: 1) more interest matches, 2) Best
 * Sellers, 3) a steady shuffle with a light lean toward the budget
 * ------------------------------------------------------------------ */

function isBestSeller(gift: Gift): boolean {
  return tolerantIncludes(gift.interests, "Best Sellers") || tolerantIncludes(gift.interests, "Best Seller");
}

/**
 * How close the gift's price sits to the user's budget, from 0 to 1. Used
 * only for the lean in tieOrder, so it never changes a displayed score or
 * which gifts qualify.
 *   - At or under budget: price / budget ($30 on a $120 budget = 0.25).
 *     Ranged prices use the top of the range up to the budget, so an $85
 *     to $175 range on a $120 budget, an open "$X+" price, or a "Your
 *     choice" gift card all count as 1.
 *   - Over budget (within the 10% cap): budget / price, just under 1.
 *   - Unknown price (0) or no budget: 0.
 */
function budgetFit(gift: Gift, answers: Answers): number {
  const budget = answers.budget;
  if (typeof budget !== "number" || budget <= 0) return 0;
  if (gift.isYourChoice) return 1;
  if (gift.price <= 0) return 0;
  if (gift.price > budget) return budget / gift.price;
  if (gift.priceOpen) return 1;
  const top = gift.priceMax !== null && gift.priceMax > gift.price ? Math.min(gift.priceMax, budget) : gift.price;
  return top / budget;
}

/** How far price leans a tie: 0 would ignore it, and a large number would always put the pricier gift first. */
const PRICE_LEAN = 0.5;

/**
 * Order among gifts that tie on everything else: a shuffle that stays the same
 * for the same person and interests, leaning toward gifts that use more of the
 * budget. The lean is light on purpose. A wide budget doesn't mean the shopper
 * wants to spend more (Dalia, 12/28/26).
 */
function tieOrder(gift: Gift, answers: Answers): number {
  const shuffle = (fnv1a(`${twinSeed(answers)}|${gift.id}`) % 1e6) / 1e6;
  return shuffle + PRICE_LEAN * budgetFit(gift, answers);
}

/**
 * Match-score thresholds.
 *
 * Behavior:
 *   - If at least MIN_RESULTS gifts clear MATCH_STRICT (≥60), we show ONLY
 *     those. Plenty of strong matches, no need to dilute with weaker ones.
 *   - With 6 to 9 strong ones, we top the list up to MIN_RESULTS with the best
 *     weaker matches (≥55), so every search shows 10 gifts when the catalog
 *     has them (Dalia, 12/20/26) without pulling in dozens of loose ones.
 *   - Otherwise we widen to MATCH_LOOSE (≥55), still a meaningful score
 *     but more permissive. May still return 0 results if nothing scores
 *     that high; the UI shows its empty state in that case.
 *   - Anything below MATCH_LOOSE is never shown.
 */
const MATCH_STRICT = 60;
const MATCH_LOOSE = 55;
const MIN_RESULTS = 10;

/**
 * Kinds that bunch up in results without being duplicates: two cookbooks
 * share few title words, so the similarity score alone misses them. Used
 * only to space out results; the /review close matches are unchanged.
 * Checked against the name; cookbooks are also caught by their description
 * ("Snoop Dogg and E-40 share more than 65 recipes...").
 */
const COOKBOOK_DESCRIPTION = /\bcookbook\b|\b\d+ (\w+ )?recipes\b/;
const SPACING_KINDS: [string, RegExp][] = [
  ["cookbook", /\bcookbooks?\b|\brecipes?\b.*\bbook\b/],
  ["gift-card", /\bgift card\b/],
  ["vinyl", /\b(vinyl|lp|record player|turntable)\b/],
  ["playing-cards", /\bplaying cards\b/],
  ["game", /\b(board game|card game|game of|game)\b/],
  ["journal", /\b(journal|planner|notebook|diary)\b/],
  ["tea", /\btea\b/],
  ["book", /\b(book(?! nook)|paperback|hardcover|novel)\b/],
  ["subscription", /\b(subscription|of the month|monthly box)\b/],
];

/** What kind of product a gift is, for spacing out results; null when unknown. */
export function giftKind(gift: Gift): string | null {
  const name = gift.name.toLowerCase();
  for (const [kind, re] of SPACING_KINDS) if (re.test(name)) return kind;
  const description = (gift.description ?? "").toLowerCase().slice(0, 160);
  if (COOKBOOK_DESCRIPTION.test(description)) return "cookbook";
  return productType(gift.name, gift.description ?? "");
}

/**
 * Similarity (see similarity.ts) at which two results are too alike to sit
 * next to each other. Lower than the /review duplicate threshold (0.4):
 * here a false alarm only swaps two near-equal results.
 */
export const NEAR_DUPLICATE = 0.3;

const similarityByCatalog = new WeakMap<Gift[], (a: string, b: string) => number>();

/** True when two gifts are the same kind of thing or near-duplicates. */
export function tooAlike(catalog: Gift[], a: Gift, b: Gift): boolean {
  const kind = giftKind(a);
  if (kind && kind === giftKind(b)) return true;
  let similarity = similarityByCatalog.get(catalog);
  if (!similarity) {
    similarity = buildSimilarity(catalog);
    similarityByCatalog.set(catalog, similarity);
  }
  return similarity(a.id, b.id) >= NEAR_DUPLICATE;
}

/**
 * Reorders an already-ranked list so equal-scoring results don't bunch up:
 * no two of the same kind (or near-duplicates) back to back, and no same
 * brand back to back. Gifts only trade places with gifts of the same score,
 * so the match % shown on the cards never goes up as you scroll, and the
 * top pick never changes.
 */
function spreadOut<T extends { gift: Gift; score: number }>(list: T[], catalog: Gift[]): T[] {
  const pool = list.slice();
  const out: T[] = [];
  const clashes = (x: T) => {
    const prev = out[out.length - 1];
    return (!!x.gift.brand && x.gift.brand === prev.gift.brand) || tooAlike(catalog, x.gift, prev.gift);
  };
  while (pool.length) {
    let pick = 0;
    if (out.length && clashes(pool[0])) {
      for (let i = 1; i < pool.length && pool[i].score === pool[0].score; i++) {
        if (!clashes(pool[i])) {
          pick = i;
          break;
        }
      }
    }
    out.push(pool.splice(pick, 1)[0]);
  }
  return out;
}

/**
 * Rank gifts. Returns every gift that clears the threshold band sorted
 * by score desc with tiebreakers. No upper cap, the Results page
 * paginates the list 8 at a time via its "Load more" control, so the
 * full set of qualified matches is available to the user. Returned
 * gifts carry their 0–100 `matchScore` for display in the UI.
 */
export function rankGifts(gifts: Gift[], answers: Answers): RankedGift[] {
  type Scored = { gift: Gift; score: number; interestHits: number; bestSeller: boolean; tieOrder: number };
  const scored: Scored[] = gifts
    .map((g) => ({
      gift: g,
      score: scoreGift(g, answers),
      interestHits: interestMatchCount(g, answers),
      bestSeller: isBestSeller(g),
      tieOrder: tieOrder(g, answers),
    }))
    .filter((s) => s.score >= 0);

  const compare = (a: Scored, b: Scored) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.interestHits !== a.interestHits) return b.interestHits - a.interestHits;
    if (a.bestSeller !== b.bestSeller) return a.bestSeller ? -1 : 1;
    return b.tieOrder - a.tieOrder;
  };

  const finalize = (list: Scored[]): RankedGift[] =>
    spreadOut(list.sort(compare), gifts).map((s) => ({ ...s.gift, matchScore: s.score }));

  // Sympathy and Wedding draw on small hand-tagged sets (and Sympathy has no
  // vibe points), so every tagged gift that passes the hard filters is shown,
  // best first; interests only set the order.
  if (answers.occasion === "sympathy" || answers.occasion === "wed") return finalize(scored);

  const above60 = scored.filter((s) => s.score >= MATCH_STRICT);
  if (above60.length >= MIN_RESULTS) return finalize(above60);
  const above55 = scored.filter((s) => s.score >= MATCH_LOOSE);
  if (above60.length > 5) return finalize(above55.sort(compare).slice(0, MIN_RESULTS));
  return finalize(above55);
}

/* ------------------------------------------------------------------ *
 * Twins: results show one gift per twin group; the others open from
 * that gift's detail view ("Similar picks").
 * ------------------------------------------------------------------ */

/**
 * Seed for the twin coin toss, built only from the stable parts of a search:
 * recipient, age, gender, and the interests (sorted). Budget, vibe, and
 * occasion are left out on purpose, so changing them never re-tosses the
 * coin. They can still change which twin shows when they change the twins'
 * match % (one twin over budget, or no longer tied). "Anyone" and no gender
 * answer count as the same.
 */
export function twinSeed(answers: Answers): string {
  const gender = answers.gender && answers.gender !== "any" ? answers.gender : "";
  const interests = [...(answers.interests ?? [])].sort().join(",");
  return [answers.recipient ?? "", answers.age ?? "", gender, interests].join("|");
}

/** FNV-1a string hash, unsigned 32-bit. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Keeps one gift per twin group in ranked results. The winner is the
 * highest match %; members tied on it get an even coin toss (50/50 for two)
 * seeded by twinSeed and the group name, so the same search always shows
 * the same winner. No Best Sellers tiebreak (the tag already counts in the score)
 * and price never decides. Gifts in `demoted` (reported by the shopper) only
 * win when every member is demoted. The winner takes the slot of the group's
 * highest-placed member, the others are dropped from the list and attached
 * to it as `twins` (best match first), and nothing else moves. Input objects
 * are not mutated.
 */
export function foldTwins(ranked: RankedGift[], seed: string, demoted: Set<string> = new Set()): RankedGift[] {
  const groups = new Map<string, RankedGift[]>();
  for (const g of ranked) {
    if (!g.twinGroup) continue;
    const members = groups.get(g.twinGroup);
    if (members) members.push(g);
    else groups.set(g.twinGroup, [g]);
  }
  // Keyed by the id of the group's first member in `ranked`, whose slot the winner takes.
  const winnerAt = new Map<string, RankedGift>();
  const folded = new Set<string>();
  for (const [name, members] of groups) {
    if (members.length < 2) continue;
    const eligible = members.some((g) => !demoted.has(g.id)) ? members.filter((g) => !demoted.has(g.id)) : members;
    const top = Math.max(...eligible.map((g) => g.matchScore));
    const tied = eligible
      .filter((g) => g.matchScore === top)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const winner = tied[fnv1a(`${seed}|${name}`) % tied.length];
    const twins = members.filter((g) => g !== winner).sort((a, b) => b.matchScore - a.matchScore);
    for (const g of members) folded.add(g.id);
    winnerAt.set(members[0].id, { ...winner, twins });
  }
  if (!folded.size) return ranked;
  return ranked.flatMap((g) => {
    const winner = winnerAt.get(g.id);
    return winner ? [winner] : folded.has(g.id) ? [] : [g];
  });
}

/**
 * The other gifts in `gift`'s twin group, for pages with no search to rank
 * by (the gift page, /review): Best Sellers first, then by name.
 */
export function twinsOf<T extends Gift>(gift: Gift, all: T[]): T[] {
  if (!gift.twinGroup) return [];
  return all
    .filter((g) => g.id !== gift.id && g.twinGroup === gift.twinGroup)
    .sort((a, b) => Number(isBestSeller(b)) - Number(isBestSeller(a)) || a.name.localeCompare(b.name));
}

/** Rotating tint palette for secondary cards (hero is always plum). */
export const SECONDARY_TONES = ["butter", "rose", "sage", "cream", "plum"] as const;

/**
 * Build the "Why we picked this" bullets shown in the product modal.
 * Each line is derived from real answer/gift data, no placeholder copy.
 */
export function buildMatchReasons(gift: Gift, answers: Answers): string[] {
  const lc = (s: string) => s.toLowerCase();
  const bullets: string[] = [];

  // Claim the budget only when the price really sits inside it (a $275
  // carry-on passes a $250 cap through the 10% fuzz, and a range gift only
  // needs some of its range inside).
  const top = Math.max(gift.price, gift.priceMax ?? 0);
  const inBudget =
    typeof answers.budget === "number" &&
    (gift.priceOpen || gift.isYourChoice ||
      (gift.price <= answers.budget && (typeof answers.budgetMin !== "number" || top >= answers.budgetMin)));
  if (typeof answers.budget === "number" && inBudget) {
    bullets.push(
      typeof answers.budgetMin === "number"
        ? `Lands inside your $${answers.budgetMin} to $${answers.budget} budget`
        : `Lands inside your $${answers.budget} budget`,
    );
  }
  if (gift.brand) {
    bullets.push(`From ${gift.brand}`);
  }

  const matchedVibes = (answers.occasion === "sympathy" ? [] : answers.vibe ?? [])
    .flatMap((v) => VIBE_LABELS[v] ?? [])
    .filter((label) => gift.types.some((t) => lc(t).includes(lc(label)) || lc(label).includes(lc(t))));
  if (matchedVibes.length) {
    bullets.push(`A ${matchedVibes.join(", ").toLowerCase()} fit`);
  }

  const matchedInterests = (answers.interests ?? [])
    .flatMap((v) => INTEREST_LABELS[v] ?? [])
    .filter((label) => gift.interests.some((i) => lc(i).includes(lc(label)) || lc(label).includes(lc(i))));
  if (matchedInterests.length) {
    bullets.push(matchedInterests.slice(0, 2).join(" · "));
  }

  return bullets.slice(0, 4);
}
