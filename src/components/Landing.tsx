import { useNavigate } from "react-router-dom";
import { AmbientGlow } from "./clay/AmbientGlow";
import { ClaySurface } from "./clay/ClaySurface";
import { GiftBox3D } from "./clay/GiftBox3D";
import { Pillow } from "./clay/Pillow";
import { useIsMobile } from "../hooks/useIsMobile";
import { track } from "../data/analytics";
import { SiteHeader } from "./clay/SiteHeader";
import { SwapTopBar } from "./clay/SwapTopBar";
import { FooterLinks } from "./clay/FooterLinks";
import { TestimonialCarousel } from "./clay/TestimonialCarousel";
import { FooterBrand } from "./clay/FooterBrand";
import { HowSteps, type HowStep } from "./clay/HowSteps";
import { GiveStepVisual, MatchStepVisual, QuizStepVisual } from "./clay/StepVisuals";
import { HomeGuides } from "./HomeGuides";
import { CatalogShowcase } from "./clay/CatalogShowcase";

const HOW_STEPS: HowStep[] = [
  { n: "01", title: "Tell us about them", body: "Closeness, vibes, budget. Five questions, no account.", visual: <QuizStepVisual /> },
  { n: "02", title: "We do the thinking", body: "Every gift is hand-curated by our team, then matched to your answers.", visual: <MatchStepVisual /> },
  { n: "03", title: "Show up looking great", body: "Send the link or just buy it yourself.", visual: <GiveStepVisual /> },
];

// 12 brands → renders cleanly as 6×2 on desktop, 3×4 on mobile.
// Brands with live gifts in the catalog. Sized to fill two even lines on desktop.
const BRANDS = [
  "Apple", "Lululemon", "Patagonia", "Pottery Barn", "Anthropologie", "Peloton",
  "Aesop", "Le Creuset", "Le Labo", "Smeg", "Bose", "LEGO",
  "Williams Sonoma", "Nintendo", "Jellycat", "Mejuri", "Ray-Ban",
];

// The 2021 launch, where the badge's "#3 Product of the Day" comes from.
// giftpicker.io/ph (workers-site/index.js) points at the 2026 launch instead.
const PRODUCTHUNT_URL = "https://www.producthunt.com/products/giftpicker-by-presently/launches/giftpicker-by-presently";

function Star({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="#E64B45">
      <path d="M8 1l2.1 4.4 4.9.7-3.5 3.4.8 4.8L8 12l-4.3 2.3.8-4.8L1 6.1l4.9-.7z" />
    </svg>
  );
}

export function Landing() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const goStart = () => {
    track("quiz_start");
    navigate("/quiz");
  };
  const goHome = () => navigate("/");

  return (
    <div style={{ background: "#FBF1E1", minHeight: "100vh", position: "relative" }}>
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AmbientGlow variant="landing" />

        <SwapTopBar />
        <SiteHeader onLogoClick={goHome}>
          <Pillow
              tone={isMobile ? "coral" : "ink"}
              size="sm"
              href="/quiz"
              onClick={goStart}
              style={isMobile ? { fontSize: 13, padding: "8px 14px" } : undefined}
            >
              Start quiz →
            </Pillow>
        </SiteHeader>

        <div
          style={{
            position: "relative",
            zIndex: 1,
            padding: isMobile ? "28px 20px 40px" : "36px 56px 64px",
            maxWidth: 1280,
            margin: "0 auto",
          }}
        >
          <main>
          {/* Hero */}
          <section
            style={{
              display: isMobile ? "block" : "grid",
              gridTemplateColumns: "1.05fr 0.95fr",
              gap: 56,
              alignItems: "center",
            }}
          >
            <div>
              <a
                href={PRODUCTHUNT_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 12px 6px 8px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.7)",
                  backdropFilter: "blur(8px)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.9), 0 4px 12px -4px rgba(80,30,30,0.15)",
                  fontFamily: "Geist, sans-serif",
                  fontSize: 12,
                  color: "#5A3F36",
                  marginBottom: 20,
                  textDecoration: "none",
                }}
              >
                <span style={{ fontSize: 14 }}>🏆</span> #3 Product of the Day on ProductHunt
              </a>

              <h1
                style={{
                  fontFamily: '"Instrument Serif", serif',
                  fontSize: isMobile ? 52 : 84,
                  lineHeight: 1.05,
                  letterSpacing: "-0.025em",
                  color: "#231410",
                  margin: 0,
                  fontWeight: 400,
                  textWrap: "pretty" as never,
                }}
              >
                The gift finder for<br />
                <em style={{ color: "#C4477E", fontStyle: "italic" }}>everyone</em> on your list.
              </h1>
              <p
                style={{
                  fontFamily: "Geist, sans-serif",
                  fontSize: isMobile ? 17 : 19,
                  lineHeight: 1.55,
                  color: "rgba(35,20,16,0.65)",
                  marginTop: 20,
                  maxWidth: 460,
                  textWrap: "pretty" as never,
                }}
              >
                Answer five quick questions about them and get a short list of actually good, hand-picked gifts.
              </p>

              <div style={{ display: "flex", gap: 12, marginTop: 28, flexWrap: "wrap" }}>
                <Pillow tone="coral" size="lg" href="/quiz" onClick={goStart}>
                  Take the quiz · 30s
                </Pillow>
              </div>

              {/* Social proof, rating + quote only. (Avatar placeholders
                  intentionally omitted until we have real user photos.) */}
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 32, flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ display: "flex", gap: 1 }}>
                      {[0, 1, 2, 3, 4].map((i) => <Star key={i} />)}
                    </div>
                    <strong style={{ fontFamily: "Geist, sans-serif", fontSize: 14, color: "#231410" }}>5/5</strong>
                  </div>
                  <div
                    style={{
                      fontFamily: '"Instrument Serif", serif',
                      fontStyle: "italic",
                      fontSize: 16,
                      color: "rgba(35,20,16,0.7)",
                      marginTop: 2,
                    }}
                  >
                    “best gift I’ve ever given.”
                  </div>
                </div>
              </div>
            </div>

            {/* Hero illustration: stacked gift boxes */}
            <div
              style={{
                position: "relative",
                height: isMobile ? 410 : 560,
                // On phones the stack sits in a centered 320px frame so the
                // boxes overlap like the desktop cluster instead of drifting
                // to the corners of a full-width panel.
                width: isMobile ? 340 : undefined,
                maxWidth: "100%",
                margin: isMobile ? "28px auto 0" : 0,
              }}
            >
              <div style={{ position: "absolute", top: isMobile ? 40 : 0, left: isMobile ? 16 : 10 }}>
                <GiftBox3D size={isMobile ? 205 : 300} color="butter" rotate={-12} ribbonColor="#FF8166" />
              </div>
              <div style={{ position: "absolute", top: isMobile ? 112 : 90, ...(isMobile ? { left: 96 } : { right: 0 }), zIndex: 2 }}>
                <GiftBox3D size={isMobile ? 245 : 350} color="coral" rotate={8} />
              </div>
              <div style={{ position: "absolute", ...(isMobile ? { top: 236, left: 56 } : { bottom: 0, left: 90 }) }}>
                <GiftBox3D size={isMobile ? 185 : 260} color="plum" rotate={4} ribbonColor="#FFC9B9" />
              </div>
              <ClaySurface
                tint="cream"
                style={{
                  position: "absolute",
                  top: isMobile ? 70 : 120,
                  right: isMobile ? 0 : 0,
                  padding: "10px 14px",
                  borderRadius: 16,
                  fontFamily: "Geist, sans-serif",
                  fontSize: 13,
                  transform: "rotate(6deg)",
                }}
              >
                <div style={{ fontWeight: 600, color: "#231410" }}>For: Maya</div>
                <div style={{ color: "rgba(35,20,16,0.55)", fontSize: 11 }}>Birthday · $50–$120</div>
              </ClaySurface>
            </div>
          </section>

          {/* How it works */}
          <section id="how" style={{ marginTop: isMobile ? 64 : 96 }}>
            <div
              style={{
                fontFamily: "Geist, sans-serif",
                fontSize: 12,
                letterSpacing: "0.14em",
                color: "rgba(35,20,16,0.55)",
                textTransform: "uppercase",
                marginBottom: 12,
              }}
            >
              How it works
            </div>
            <h2
              style={{
                fontFamily: '"Instrument Serif", serif',
                fontSize: isMobile ? 36 : 48,
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                color: "#231410",
                margin: "0 0 28px",
                fontWeight: 400,
              }}
            >
              Three steps to a <em style={{ color: "#C4477E", fontStyle: "italic" }}>great</em> gift.
            </h2>
            <HowSteps steps={HOW_STEPS} isMobile={isMobile} />
          </section>

          {/* The catalog: coral band with the gift rows, brand names, and the way in */}
          <div style={{ marginTop: isMobile ? 64 : 96 }}>
            <CatalogShowcase isMobile={isMobile} brands={BRANDS} onStart={goStart} />
          </div>

          {/* Testimonials */}
          {/* Kept off ClaySurface on purpose so this band doesn't mirror the step cards above. */}
          <section id="testimonials" style={{ marginTop: isMobile ? 64 : 96 }}>
            <TestimonialCarousel isMobile={isMobile} />
          </section>

          {/* Gift swap: GiftSwapper, our Secret Santa and White Elephant app (served at /gift-swap). */}
          <section
            id="gift-swap"
            style={{
              marginTop: isMobile ? 64 : 96,
              padding: isMobile ? "28px 22px 0" : "40px 48px",
              borderRadius: 28,
              background: "#FBE0D6",
              display: "flex",
              flexDirection: isMobile ? "column" : "row",
              alignItems: "center",
              gap: isMobile ? 8 : 40,
              overflow: "hidden",
            }}
          >
            <div style={{ flex: "1 1 0" }}>
              <div
                style={{
                  fontFamily: "Geist, sans-serif",
                  fontSize: 12,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: "rgba(35,20,16,0.55)",
                  marginBottom: 10,
                }}
              >
                New: Gift swap
              </div>
              <h2
                style={{
                  fontFamily: '"Instrument Serif", serif',
                  fontSize: isMobile ? 34 : 48,
                  lineHeight: 1.05,
                  letterSpacing: "-0.02em",
                  color: "#231410",
                  margin: "0 0 14px",
                  fontWeight: 400,
                }}
              >
                Doing Secret Santa this year?
              </h2>
              <p
                style={{
                  fontFamily: "Geist, sans-serif",
                  fontSize: isMobile ? 16 : 18,
                  lineHeight: 1.5,
                  color: "rgba(35,20,16,0.72)",
                  margin: "0 0 24px",
                  maxWidth: 480,
                }}
              >
                GiftSwapper pairs people who share interests and gives everyone gift ideas for their person. Play Secret Santa
                or White Elephant with your family, friends, or coworkers.
              </p>
              <Pillow
                tone="coral"
                size="md"
                href="/gift-swap"
                onClick={() => {
                  track("gift_swap_click", { from: "home" });
                  // A full page load: /gift-swap is served by the worker from the swap app.
                  window.location.assign("/gift-swap");
                }}
              >
                Start a gift swap →
              </Pillow>
            </div>
            <img
              src="/gift-swap-arms.svg"
              alt=""
              width={390}
              height={270}
              loading="lazy"
              style={{
                flex: "0 0 auto",
                width: isMobile ? "100%" : 360,
                height: "auto",
                maxWidth: 420,
                // The arms reach in from both sides; fade them there so they trail off instead of stopping at the image edge.
                maskImage: "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)",
                WebkitMaskImage: "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)",
              }}
            />
          </section>

          {/* Closing CTA */}
          <section style={{ marginTop: isMobile ? 64 : 96, textAlign: "center" }}>
            <h2
              style={{
                fontFamily: '"Instrument Serif", serif',
                fontSize: isMobile ? 38 : 64,
                lineHeight: 1.08,
                letterSpacing: "-0.02em",
                color: "#231410",
                margin: "0 auto 24px",
                fontWeight: 400,
                maxWidth: 680,
                textWrap: "balance" as never,
              }}
            >
              They deserve better than <em style={{ color: "#C4477E", fontStyle: "italic" }}>another</em> scented candle.
            </h2>
            <Pillow tone="coral" size="lg" href="/quiz" onClick={goStart}>Take the quiz →</Pillow>
          </section>

          {/* For brands */}
          <section
            id="brands-cta"
            style={{
              marginTop: isMobile ? 48 : 72,
              padding: isMobile ? "22px 20px" : "24px 32px",
              borderRadius: 22,
              background: "rgba(196,71,126,0.07)",
              display: "flex",
              flexDirection: isMobile ? "column" : "row",
              alignItems: isMobile ? "flex-start" : "center",
              justifyContent: "space-between",
              gap: isMobile ? 16 : 24,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: "Geist, sans-serif",
                  fontSize: 12,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: "rgba(35,20,16,0.55)",
                  marginBottom: 6,
                }}
              >
                For brands
              </div>
              <div
                style={{
                  fontFamily: '"Instrument Serif", serif',
                  fontSize: isMobile ? 22 : 26,
                  lineHeight: 1.2,
                  color: "#231410",
                }}
              >
                Make something people love to give? Submit it for review.
              </div>
            </div>
            <Pillow tone="cream" size="md" href="/brands" onClick={() => navigate("/brands")} style={{ flexShrink: 0 }}>
              Submit a product →
            </Pillow>
          </section>

          <HomeGuides />

          {/* Footer */}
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
          </footer>
        </div>
      </div>
    </div>
  );
}
