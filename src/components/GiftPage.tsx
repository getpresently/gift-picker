import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AmbientGlow } from "./clay/AmbientGlow";
import { ClaySurface } from "./clay/ClaySurface";
import { GiftBox3D } from "./clay/GiftBox3D";
import { Pillow } from "./clay/Pillow";
import { PriceDisplay } from "./clay/PriceDisplay";
import { useIsMobile } from "../hooks/useIsMobile";
import { useImageFallback } from "../hooks/useImageFallback";
import { useGifts } from "../data/giftsApi";
import { track } from "../data/analytics";
import { buyLinks } from "../data/affiliate";
import { AffiliateDisclosure } from "./clay/AffiliateDisclosure";
import { SiteHeader } from "./clay/SiteHeader";
import { FooterLinks } from "./clay/FooterLinks";
import { FooterBrand } from "./clay/FooterBrand";
import { SwapShoutout } from "./clay/SwapShoutout";
import { GiftCard } from "./clay/GiftCard";
import { TwinRow } from "./clay/TwinRow";
import { PairRow } from "./clay/PairRow";
import { BuyButtons } from "./clay/BuyButtons";
import { SECONDARY_TONES, twinsOf } from "../data/gifts";
import { pairedGifts, pairedTitle, relatedGifts } from "../data/related";
import { toggleSaved, useSaved } from "../data/saved";
import { postsFeaturing } from "../data/posts";
import { buildGiftShareUrl, dropShareRef, hasShareRef } from "../data/share";

/**
 * Standalone, shareable page for a single gift at /gift/:giftId.
 *
 * This is the client-side render; the Cloudflare Worker prerenders
 * title/meta/OG and a static content block into the served HTML for
 * crawlers, so these URLs are indexable even without JavaScript.
 * Gift ids are the sheet row ids ("r2", "r3", ...) synthesized by the
 * Apps Script, so links survive as long as rows aren't reordered.
 */

export function GiftPage() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { giftId } = useParams<{ giftId: string }>();
  const { data: allGifts, loading, error } = useGifts();

  const gift = useMemo(
    () => allGifts.find((g) => g.id === giftId) ?? null,
    [allGifts, giftId],
  );
  const { failed: imgFailed, onError: onImgError, loaded: imgLoaded, onLoad: onImgLoad } = useImageFallback(gift?.image);

  const twins = useMemo(() => (gift ? twinsOf(gift, allGifts) : []), [gift, allGifts]);
  const pairs = useMemo(() => (gift ? pairedGifts(gift, allGifts) : []), [gift, allGifts]);
  const related = useMemo(() => {
    if (!gift) return [];
    const paired = new Set(pairs.map((p) => p.gift.id));
    return relatedGifts(gift, allGifts, 4 + pairs.length).filter((g) => !paired.has(g.id)).slice(0, 4);
  }, [gift, allGifts, pairs]);
  const featuredIn = useMemo(() => (gift ? postsFeaturing(gift.id) : []), [gift]);
  const saved = useSaved();
  const toggleSave = (id: string) => {
    if (toggleSaved(id)) track("gift_save", { gift_id: id, source: "gift_page_related" });
  };

  // A copied gift link ends in ?ref=share. Read it once on load (the twin and
  // related links reuse this page for other gifts), drop it from the address
  // bar, and count the open once the gift's name is known.
  const [sharedId] = useState(() => (hasShareRef(window.location.search) ? giftId : undefined));
  useEffect(() => {
    if (sharedId) dropShareRef();
  }, [sharedId]);
  const countedShareOpen = useRef(false);
  useEffect(() => {
    if (!sharedId || loading || countedShareOpen.current) return;
    countedShareOpen.current = true;
    const shared = allGifts.find((g) => g.id === sharedId);
    track("share_open", { share_type: "gift", gift_id: sharedId, gift_name: shared?.name, brand: shared?.brand });
  }, [sharedId, loading, allGifts]);

  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    if (!gift) return;
    try {
      await navigator.clipboard.writeText(buildGiftShareUrl(gift.id));
      setCopied(true);
      track("gift_link_copy", { gift_id: gift.id, gift_name: gift.name, brand: gift.brand, price: gift.price, source: "gift_page" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable: leave the button as-is.
    }
  };

  return (
    <div style={{ background: "#FBF1E1", minHeight: "100vh", position: "relative" }}>
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AmbientGlow variant="results" tops={isMobile ? [115, 690] : [86, 513]} />

        <SiteHeader onLogoClick={() => navigate("/")}>
          <Pillow tone="coral" size="sm" href="/quiz" onClick={() => navigate("/quiz")}>
              Find a gift →
            </Pillow>
        </SiteHeader>

        <div
          style={{
            position: "relative",
            zIndex: 1,
            padding: isMobile ? "28px 20px 48px" : "48px 56px 64px",
            maxWidth: 980,
            margin: "0 auto",
          }}
        >
          {/* At least a screen tall in every state, so the footer never shows
              first and then jumps down when the gift arrives. */}
          <main style={{ minHeight: loading ? "120vh" : "100vh" }}>
          {loading && (
            <p
              style={{
                fontFamily: "Geist, sans-serif",
                textAlign: "center",
                color: "rgba(35,20,16,0.55)",
                padding: "80px 0",
              }}
            >
              Loading this gift…
            </p>
          )}

          {!loading && (error || !gift) && (
            <div style={{ textAlign: "center", padding: "60px 0" }}>
              <h1
                style={{
                  fontFamily: '"Instrument Serif", serif',
                  fontSize: isMobile ? 32 : 44,
                  fontWeight: 400,
                  color: "#231410",
                  margin: "0 0 12px",
                }}
              >
                We couldn't find that gift.
              </h1>
              <p
                style={{
                  fontFamily: "Geist, sans-serif",
                  fontSize: 15,
                  color: "rgba(35,20,16,0.6)",
                  margin: "0 0 24px",
                }}
              >
                It may have been retired from the catalog. Take the quiz and
                we'll find you something even better.
              </p>
              <Pillow tone="coral" size="lg" href="/quiz" onClick={() => navigate("/quiz")}>
                Take the quiz · 30s
              </Pillow>
            </div>
          )}

          {!loading && !error && gift && (
            <ClaySurface
              tint="cream"
              style={{ padding: isMobile ? 18 : 28, overflow: "hidden" }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: isMobile ? 18 : 32,
                  alignItems: "start",
                }}
              >
                {/* Image well */}
                <div
                  style={{
                    position: "relative",
                    aspectRatio: "1/1",
                    borderRadius: 18,
                    background: "linear-gradient(160deg, #FFE9A8, #F7C76A)",
                    overflow: "hidden",
                    boxShadow:
                      "inset 0 0 0 1px rgba(255,255,255,0.18), inset 0 -20px 40px -10px rgba(0,0,0,0.12)",
                  }}
                >
                  {gift.image && !imgFailed ? (
                    <img
                      key={gift.image}
                      src={gift.image}
                      alt={gift.name}
                      onError={onImgError}
                      onLoad={onImgLoad}
                      style={{
                        opacity: imgLoaded ? 1 : 0,
                        transition: "opacity 160ms ease",
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <GiftBox3D size={isMobile ? 150 : 210} color="butter" rotate={-10} ribbonColor="#FF8166" />
                    </div>
                  )}
                </div>

                {/* Content */}
                <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
                  {gift.brand && (
                    <div
                      style={{
                        fontFamily: "Geist, sans-serif",
                        fontSize: 11,
                        letterSpacing: "0.14em",
                        textTransform: "uppercase",
                        color: "rgba(35,20,16,0.55)",
                        fontWeight: 600,
                      }}
                    >
                      {gift.brand}
                    </div>
                  )}
                  <h1
                    style={{
                      fontFamily: '"Instrument Serif", serif',
                      fontSize: isMobile ? 30 : 40,
                      fontWeight: 400,
                      lineHeight: 1.1,
                      letterSpacing: "-0.02em",
                      margin: 0,
                      color: "#231410",
                    }}
                  >
                    {gift.name}
                  </h1>
                  <PriceDisplay gift={gift} variant="hero" />
                  {gift.description && (
                    <p
                      style={{
                        fontFamily: "Geist, sans-serif",
                        fontSize: 15,
                        lineHeight: 1.6,
                        color: "rgba(35,20,16,0.75)",
                        margin: 0,
                      }}
                    >
                      {gift.description}
                    </p>
                  )}
                  {gift.interests.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {gift.interests.map((t) => (
                        <span
                          key={t}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            background: "rgba(35,20,16,0.06)",
                            fontFamily: "Geist, sans-serif",
                            fontSize: 12,
                            color: "rgba(35,20,16,0.7)",
                          }}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  <BuyButtons gift={gift} source="gift_page" oneRow={!isMobile} style={{ marginTop: 8 }} />

                  <button
                    type="button"
                    onClick={copyLink}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      alignSelf: "flex-start",
                      fontFamily: "Geist, sans-serif",
                      fontSize: 12,
                      color: copied ? "#4CAF50" : "rgba(35,20,16,0.55)",
                      cursor: "pointer",
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                    }}
                  >
                    {copied ? "Link copied ✓" : "🔗 Copy link to this gift"}
                  </button>

                  <TwinRow
                    twins={twins}
                    style={{ marginTop: 8 }}
                    onOpen={(t) => {
                      track("gift_twin_open", { gift_id: t.id, from_gift_id: gift.id, source: "gift_page" });
                      navigate(`/gift/${t.id}`);
                      window.scrollTo({ top: 0 });
                    }}
                  />

                  {/* The gift guides that recommend this gift (from src/data/posts.ts). */}
                  {featuredIn.length > 0 && (
                    <p
                      style={{
                        fontFamily: "Geist, sans-serif",
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: "rgba(35,20,16,0.55)",
                        margin: "4px 0 0",
                      }}
                    >
                      Featured in:{" "}
                      {featuredIn.map((p, i) => (
                        <span key={p.slug}>
                          {i > 0 && ", "}
                          <a
                            href={`/blog/${p.slug}`}
                            onClick={(e) => {
                              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                              e.preventDefault();
                              track("gift_featured_in_open", { gift_id: gift.id, slug: p.slug });
                              navigate(`/blog/${p.slug}`);
                            }}
                            style={{ color: "rgba(35,20,16,0.75)", textDecoration: "underline", textUnderlineOffset: 3 }}
                          >
                            {p.title}
                          </a>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>

              <PairRow title={pairedTitle(gift)} pairs={pairs} isMobile={isMobile} style={{ marginTop: isMobile ? 24 : 28 }} />
            </ClaySurface>
          )}

          {/* More gifts like this: keeps a shared link from being a dead end */}
          {!loading && !error && gift && related.length > 0 && (
            <section style={{ marginTop: isMobile ? 36 : 52 }}>
              <div style={{ textAlign: "center", margin: isMobile ? "0 0 18px" : "0 0 24px" }}>
                <span
                  style={{
                    fontFamily: "Geist, sans-serif",
                    fontSize: 12,
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: "rgba(35,20,16,0.5)",
                  }}
                >
                  More gifts like this
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
                  gap: isMobile ? 12 : 18,
                }}
              >
                {related.map((g, i) => (
                  <GiftCard
                    key={g.id}
                    gift={g}
                    tone={SECONDARY_TONES[i % SECONDARY_TONES.length]}
                    saved={saved.has(g.id)}
                    onToggleSave={toggleSave}
                    isMobile={isMobile}
                    href={`/gift/${g.id}`}
                    buySource="gift_page_related"
                    onOpenDetails={() => {
                      track("gift_related_open", { from: gift.id, to: g.id });
                      navigate(`/gift/${g.id}`);
                      window.scrollTo({ top: 0 });
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Cross-sell into the quiz */}
          {!loading && !error && gift && (
            <div style={{ textAlign: "center", marginTop: isMobile ? 32 : 44 }}>
              <p
                style={{
                  fontFamily: '"Instrument Serif", serif',
                  fontSize: isMobile ? 22 : 26,
                  color: "#231410",
                  margin: "0 0 14px",
                }}
              >
                Not quite it? Find their <em style={{ color: "#C4477E" }}>perfect</em> gift.
              </p>
              <Pillow tone="ink" size="lg" href="/quiz" onClick={() => navigate("/quiz")}>
                Take the 30-second quiz →
              </Pillow>
            </div>
          )}

          {!loading && !error && gift && <SwapShoutout from="gift_page" isMobile={isMobile} />}

          </main>
          <footer
            style={{
              marginTop: isMobile ? 40 : 56,
              paddingTop: 24,
              borderTop: "1px solid rgba(35,20,16,0.08)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 16,
            }}
          >
            <FooterBrand />
            <FooterLinks />
            {gift && (pairs.length > 0 || [gift, ...related].some((g) => buyLinks(g).amazon)) && <AffiliateDisclosure />}
          </footer>
        </div>
      </div>
    </div>
  );
}
