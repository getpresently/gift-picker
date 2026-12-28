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
 * a gift that isn't sold on Amazon, gifts that are get a small nudge into the
 * row and come first in it, since they are the only way that page can earn
 * (Dalia, 12/28/26: "amazon gifts should go first").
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
    .sort((a, b) => (canEarn ? 0 : Number(!!buyLinks(b.g).amazon) - Number(!!buyLinks(a.g).amazon)))
    .map((x) => x.g);
}

/**
 * Gifts for the same person, picked by hand and shown right under the page's
 * Buy button, in place of the "More gifts like this" row. Claude Pro gets more
 * store clicks than any other gift and has no Amazon link, so its row is for
 * someone who works with Claude all day (Dalia, 12/27/26). Add a page here once
 * its picks have been chosen.
 */
const PAIRED_WITH: Record<string, { title: string; gifts: { id: string; title: string; note: string }[] }> = {
  r620: {
    title: "For someone who uses Claude all day",
    gifts: [
      { id: "r459", title: "Stream Deck", note: "One press opens Claude or pastes a saved prompt" },
      { id: "r847", title: "Retro Mechanical Keyboard", note: "Nintendo-style keys for a lot of typing" },
      { id: "r623", title: "Plaud NotePin S", note: "Records meetings and writes up the notes" },
      { id: "r1126", title: "Turing Machine", note: "A code-cracking game against a paper computer" },
    ],
  },
};

/** A paired gift with a short name and a line on what it is, since the row has no description. */
export type PairedGift = { gift: Gift; title: string; note: string };

/** The hand-picked pairs for this gift that are live and sold on Amazon, in order. */
export function pairedGifts(gift: Gift, all: Gift[]): PairedGift[] {
  return (PAIRED_WITH[gift.id]?.gifts ?? []).flatMap(({ id, title, note }) =>
    all.filter((g) => g.id === id && buyLinks(g).amazon).map((g) => ({ gift: g, title, note })),
  );
}

/** The heading over this gift's pairs. */
export const pairedTitle = (gift: Gift): string => PAIRED_WITH[gift.id]?.title ?? "";
