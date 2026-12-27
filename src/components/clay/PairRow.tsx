import type { CSSProperties } from "react";
import { useImageFallback } from "../../hooks/useImageFallback";
import { affiliateUrl, buyLinks } from "../../data/affiliate";
import { trackGiftBuy } from "./BuyButtons";
import type { PairedGift } from "../../data/related";

type Props = {
  /** Gifts to add to the one on the page, all sold on Amazon. None renders nothing. */
  pairs: PairedGift[];
  /** Side by side on desktop, stacked on phones. */
  isMobile: boolean;
  style?: CSSProperties;
};

/**
 * "Add something to unwrap": a few gifts that go with one that arrives by
 * email. Each opens its Amazon page, and the click is counted as source
 * "gift_page_pair" so the dashboard can tell whether the row earns.
 */
export function PairRow({ pairs, isMobile, style }: Props) {
  if (!pairs.length) return null;
  return (
    <section style={style} aria-labelledby="pair-row-title">
      <h2
        id="pair-row-title"
        style={{
          fontFamily: '"Instrument Serif", serif',
          fontSize: isMobile ? 22 : 24,
          fontWeight: 400,
          lineHeight: 1.2,
          color: "#231410",
          margin: "0 0 12px",
        }}
      >
        Add something to unwrap
      </h2>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : `repeat(${pairs.length}, minmax(0, 1fr))`,
          gap: isMobile ? 8 : 12,
        }}
      >
        {pairs.map(({ gift: g, title, note }) => (
          <a
            key={g.id}
            href={affiliateUrl(buyLinks(g).amazon)}
            target="_blank"
            rel="sponsored noopener"
            onClick={() => trackGiftBuy(g, "amazon", "gift_page_pair")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: 10,
              borderRadius: 14,
              background: "rgba(35,20,16,0.045)",
              textDecoration: "none",
              fontFamily: "Geist, sans-serif",
              minWidth: 0,
            }}
          >
            <PairThumb src={g.image} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 600, lineHeight: 1.3, color: "#231410" }}>{title}</span>
              <span style={{ display: "block", marginTop: 2, fontSize: 13, lineHeight: 1.35, color: "rgba(35,20,16,0.65)" }}>{note}</span>
              <span style={{ display: "block", marginTop: 4, fontSize: 13, color: "rgba(35,20,16,0.75)" }}>
                {g.priceLabel} on <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>Amazon →</span>
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

const THUMB: CSSProperties = { width: 76, height: 76, borderRadius: 10, background: "#fff", flexShrink: 0 };

/** The gift's photo, or a plain tile with a gift emoji when it fails to load. */
function PairThumb({ src }: { src: string }) {
  const { failed, onError } = useImageFallback(src);
  if (!src || failed) {
    return (
      <span aria-hidden style={{ ...THUMB, display: "grid", placeItems: "center", fontSize: 26 }}>
        🎁
      </span>
    );
  }
  return <img key={src} src={src} alt="" onError={onError} style={{ ...THUMB, objectFit: "cover" }} />;
}
