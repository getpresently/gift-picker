import { Pillow } from "./Pillow";
import { track } from "../../data/analytics";

/** Retires itself after Christmas, with the homepage top bar; Secret Santa season is over by then. */
const SHOW_UNTIL = "2026-12-26";

/**
 * A small blush card pointing to GiftSwapper (/gift-swap) at the bottom of
 * gift pages and results. Kept quieter than the page's own actions: cream
 * button, below everything else. /gift-swap is served by the worker from the
 * swap app, so the link is a full page load, not this app's router.
 */
export function SwapShoutout({ from, isMobile }: { from: "gift_page" | "results"; isMobile: boolean }) {
  if (new Date().toISOString().slice(0, 10) >= SHOW_UNTIL) return null;
  return (
    <aside
      aria-label="GiftSwapper"
      style={{
        marginTop: isMobile ? 40 : 56,
        padding: isMobile ? "22px 20px" : "26px 32px",
        borderRadius: 24,
        background: "#FBE0D6",
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        alignItems: isMobile ? "flex-start" : "center",
        gap: isMobile ? 16 : 28,
      }}
    >
      <div style={{ flex: "1 1 0" }}>
        <p
          style={{
            fontFamily: '"Instrument Serif", serif',
            fontSize: isMobile ? 24 : 28,
            lineHeight: 1.1,
            color: "#231410",
            margin: "0 0 6px",
          }}
        >
          Doing Secret Santa this year?
        </p>
        <p
          style={{
            fontFamily: "Geist, sans-serif",
            fontSize: isMobile ? 14 : 15,
            lineHeight: 1.5,
            color: "rgba(35,20,16,0.72)",
            margin: 0,
            maxWidth: 520,
          }}
        >
          GiftSwapper, from the GiftPicker team, draws names for you, pairs people who share interests, and sends everyone
          gift ideas for their person.
        </p>
      </div>
      <Pillow
        tone="cream"
        size="md"
        href="/gift-swap"
        onClick={() => {
          track("gift_swap_click", { from });
          window.location.assign("/gift-swap");
        }}
      >
        Try GiftSwapper →
      </Pillow>
    </aside>
  );
}
