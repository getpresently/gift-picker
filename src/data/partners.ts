import type { BrandClicks, StoreClicks } from "./insights";

/**
 * Which stores have a partner program, and how GiftPicker could join it.
 * Researched 12/27/26 from the brands' and networks' own pages; `unsure` marks
 * the ones only a third-party directory, a search result, or an old page
 * mentions. Impact turned GiftPicker down in December 2026, so a store on
 * Impact needs another way in. A network listing a store doesn't promise that
 * it accepts every site.
 */
export type PartnerStore = {
  name: string;
  /** Store addresses without "www."; a subdomain of one counts too. */
  hosts: string[];
  /** Its own program runs on Impact. */
  impact?: boolean;
  /** Networks other than Impact, best first. */
  ways: string[];
  unsure?: boolean;
};

export const PARTNER_STORES: PartnerStore[] = [
  { name: "Cameo", hosts: ["cameo.com"], impact: true, ways: ["Sovrn"] },
  { name: "Uncommon Goods", hosts: ["uncommongoods.com"], impact: true, ways: ["Skimlinks"], unsure: true },
  { name: "Crate & Barrel", hosts: ["crateandbarrel.com"], impact: true, ways: ["Sovrn", "Skimlinks"] },
  { name: "Target", hosts: ["target.com"], impact: true, ways: ["Sovrn", "Skimlinks"] },
  { name: "Walmart", hosts: ["walmart.com"], impact: true, ways: ["Sovrn", "Skimlinks"] },
  { name: "Fever", hosts: ["feverup.com"], impact: true, ways: ["FlexOffers", "Tradedoubler"], unsure: true },
  { name: "Music & Arts", hosts: ["musicarts.com"], impact: true, ways: ["FlexOffers"], unsure: true },
  { name: "Barnes & Noble", hosts: ["barnesandnoble.com"], impact: true, ways: ["FlexOffers"] },
  { name: "Williams Sonoma", hosts: ["williams-sonoma.com"], impact: true, ways: [], unsure: true },
  { name: "Pottery Barn", hosts: ["potterybarn.com", "potterybarnkids.com", "pbteen.com"], impact: true, ways: [], unsure: true },
  { name: "West Elm", hosts: ["westelm.com"], impact: true, ways: [], unsure: true },
  { name: "Artifact Uprising", hosts: ["artifactuprising.com"], impact: true, ways: ["Skimlinks"], unsure: true },
  { name: "Harry & David", hosts: ["harryanddavid.com"], impact: true, ways: ["FlexOffers"], unsure: true },
  { name: "Lovevery", hosts: ["lovevery.com"], impact: true, ways: [], unsure: true },
  { name: "Therabody", hosts: ["therabody.com"], impact: true, ways: ["FlexOffers"] },
  { name: "Cotopaxi", hosts: ["cotopaxi.com"], impact: true, ways: [] },
  { name: "CB2", hosts: ["cb2.com"], ways: ["Sovrn", "FlexOffers"] },
  { name: "StubHub", hosts: ["stubhub.com"], ways: ["Partnerize"], unsure: true },
  { name: "iFLY", hosts: ["iflyworld.com"], ways: ["FlexOffers"] },
  { name: "ClassBento", hosts: ["classbento.com"], ways: ["Commission Factory"], unsure: true },
  { name: "Trtl", hosts: ["trtltravel.com"], ways: ["Its own creator program"] },
  { name: "Jellycat", hosts: ["jellycat.com"], ways: ["Rakuten"], unsure: true },
  { name: "Sharper Image", hosts: ["sharperimage.com"], ways: ["FlexOffers"] },
  { name: "LEGO", hosts: ["lego.com"], ways: ["Rakuten"] },
  { name: "Etsy", hosts: ["etsy.com"], ways: ["Rakuten"] },
  { name: "Lululemon", hosts: ["lululemon.com"], ways: ["Awin"] },
  { name: "Wild One", hosts: ["wildone.com"], ways: ["Awin", "FlexOffers"] },
  { name: "Leatherology", hosts: ["leatherology.com"], ways: ["FlexOffers"] },
  { name: "Anthropologie", hosts: ["anthropologie.com"], ways: ["FlexOffers"] },
  { name: "Away", hosts: ["awaytravel.com"], ways: ["FlexOffers"] },
  { name: "Bose", hosts: ["bose.com"], ways: ["FlexOffers"], unsure: true },
  { name: "Papier", hosts: ["papier.com"], ways: ["Awin"], unsure: true },
  { name: "Food52", hosts: ["food52.com"], ways: ["Partnerize"], unsure: true },
  { name: "Sephora", hosts: ["sephora.com"], ways: ["Rakuten"], unsure: true },
  { name: "UGG", hosts: ["ugg.com"], ways: ["Rakuten"], unsure: true },
  { name: "Claude", hosts: ["claude.ai"], ways: [] },
  { name: "Airbnb", hosts: ["airbnb.com"], ways: [] },
  { name: "Movement", hosts: ["movementgyms.com"], ways: [] },
  { name: "Bandcamp", hosts: ["bandcamp.com"], ways: [] },
  { name: "L.A. Burdick", hosts: ["burdickchocolate.com"], ways: [] },
  { name: "Cornell Lab of Ornithology", hosts: ["allaboutbirds.org"], ways: [] },
  { name: "Korg", hosts: ["korgusshop.com"], ways: [] },
  { name: "MoMA Design Store", hosts: ["store.moma.org"], ways: [] },
  { name: "8BitDo", hosts: ["8bitdo.com"], ways: [] },
  { name: "Nintendo", hosts: ["nintendo.com"], ways: [] },
  { name: "Zabar's", hosts: ["zabars.com"], ways: [] },
  { name: "Phaidon", hosts: ["phaidon.com"], ways: [] },
  { name: "Michael Aram", hosts: ["michaelaram.com"], ways: [] },
];

export const partnerStore = (host: string): PartnerStore | undefined =>
  PARTNER_STORES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`)));

export type PartnerRow = { key: string; name: string; clicks: number; gifts: StoreClicks["gifts"]; note: string };
export type PartnerGroup = { key: "impact" | "other" | "none" | "unchecked"; title: string; clicks: number; rows: PartnerRow[] };

const either = (ways: string[]) => (ways.length > 1 ? `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}` : ways[0]);

function noteFor(s: PartnerStore | undefined): string {
  if (!s) return "";
  if (s.impact && !s.ways.length) return `No other way in found${s.unsure ? ". Impact itself is unconfirmed" : ""}`;
  if (!s.ways.length) return "";
  return `${s.impact ? "Try " : ""}${either(s.ways)}${s.unsure ? ", unconfirmed" : ""}`;
}

/** Clicks to brands' stores, grouped by how GiftPicker could get paid for them. Empty groups are left out. */
export function partnerGroups(b: BrandClicks): PartnerGroup[] {
  const titles: Record<PartnerGroup["key"], string> = {
    impact: "On Impact, which turned us down", other: "On another network", none: "No program found", unchecked: "Not checked yet",
  };
  const groups = new Map<PartnerGroup["key"], Map<string, PartnerRow>>();
  for (const s of b.stores) {
    const p = partnerStore(s.host);
    const kind = !p ? "unchecked" : p.impact ? "impact" : p.ways.length ? "other" : "none";
    const rows = groups.get(kind) ?? new Map<string, PartnerRow>();
    const name = p?.name ?? s.host;
    const row = rows.get(name) ?? { key: name, name, clicks: 0, gifts: [], note: noteFor(p) };
    row.clicks += s.clicks;
    row.gifts = [...row.gifts, ...s.gifts];
    rows.set(name, row);
    groups.set(kind, rows);
  }
  return (["impact", "other", "none", "unchecked"] as const).flatMap((key) => {
    const rows = [...(groups.get(key)?.values() ?? [])].sort((x, y) => y.clicks - x.clicks || x.name.localeCompare(y.name));
    return rows.length ? [{ key, title: titles[key], clicks: rows.reduce((a, r) => a + r.clicks, 0), rows }] : [];
  });
}
