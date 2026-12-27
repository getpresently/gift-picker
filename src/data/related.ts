import { buyLinks } from "./affiliate";
import { isOneOccasionGift, type Gift } from "./gifts";
import { productType } from "./similarity";

const norm = (s: string) => s.trim().toLowerCase();
const overlap = (a: string[], b: string[]) => {
  const bs = new Set(b.map(norm));
  return a.filter((v) => bs.has(norm(v))).length;
};

/**
 * Gifts to suggest under a gift page. Same audience only (a shared age tag,
 * nothing made for the other gender), ranked by shared interests first, then
 * shared vibes and relations, with a nudge toward a similar price. Gifts of
 * the same product type are pushed down so the row offers alternatives
 * rather than near-copies of the gift on the page, and each brand appears
 * at most once. The gift's twins are left out: the page shows them in their
 * own row. A gift made for one occasion (a grief book, a newborn set) shows
 * only on the page of another gift made for that same occasion. On the page of
 * a gift that isn't sold on Amazon, gifts that are get a small nudge, since
 * they are the only way that page can earn.
 */
export function relatedGifts(gift: Gift, all: Gift[], count = 4): Gift[] {
  const interests = gift.interests.filter((i) => !/^best sellers?$/i.test(i.trim()));
  const type = productType(gift.name, gift.description);
  const canEarn = !!buyLinks(gift).amazon;
  return all
    .filter((g) => g.id !== gift.id && (!g.status || g.status.trim() === "Live"))
    .filter((g) => !(gift.twinGroup && g.twinGroup === gift.twinGroup))
    .filter((g) => !gift.ages.length || !g.ages.length || overlap(gift.ages, g.ages) > 0)
    .filter((g) => !(gift.gender && g.gender && gift.gender !== g.gender))
    .filter((g) => !isOneOccasionGift(g) || (isOneOccasionGift(gift) && overlap(g.occasions, gift.occasions) > 0))
    .map((g) => {
      const sharedInterests = overlap(interests, g.interests);
      let score = sharedInterests * 3 + overlap(gift.types, g.types) + overlap(gift.relations, g.relations) * 0.5;
      if (gift.price > 0 && g.price > 0) {
        const ratio = Math.max(gift.price, g.price) / Math.min(gift.price, g.price);
        if (ratio <= 2) score += 2;
        else if (ratio <= 4) score += 1;
      }
      if (type && productType(g.name, g.description) === type) score -= 4;
      if (norm(g.brand) === norm(gift.brand)) score -= 1;
      if (!canEarn && buyLinks(g).amazon) score += 1.5;
      return { g, score, sharedInterests };
    })
    .filter((x) => x.sharedInterests > 0)
    .sort((a, b) => b.score - a.score)
    // One gift per brand, so the row never shows two near-identical picks.
    .filter((x, i, list) => list.findIndex((y) => norm(y.g.brand) === norm(x.g.brand)) === i)
    .slice(0, count)
    .map((x) => x.g);
}

/**
 * Something to wrap alongside a gift that arrives by email, picked by hand and
 * shown right under its Buy button. Claude Pro gets more store clicks than any
 * other gift and has no Amazon link, and Dalia sees it as a gift for people who
 * build things (12/27/26). Add a page here once its picks have been chosen.
 */
const PAIRED_WITH: Record<string, { id: string; title: string; note: string }[]> = {
  r620: [
    { id: "r1126", title: "Turing Machine", note: "A code-cracking board game" },
    { id: "r503", title: "Open Circuits", note: "A photo book of electronics, cut open" },
    { id: "r749", title: "Arduino Starter Kit", note: "13 electronics projects to build" },
  ],
};

/** A paired gift with a short name and a line on what it is, since the row has no description. */
export type PairedGift = { gift: Gift; title: string; note: string };

/** The hand-picked pairs for this gift that are live and sold on Amazon, in order. */
export function pairedGifts(gift: Gift, all: Gift[]): PairedGift[] {
  return (PAIRED_WITH[gift.id] ?? []).flatMap(({ id, title, note }) =>
    all.filter((g) => g.id === id && buyLinks(g).amazon).map((g) => ({ gift: g, title, note })),
  );
}
