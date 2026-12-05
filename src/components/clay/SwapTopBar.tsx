import { useState } from "react";
import { useIsMobile } from "../../hooks/useIsMobile";
import { track } from "../../data/analytics";

/** The bar retires itself after Christmas; Secret Santa season is over by then. */
const SHOW_UNTIL = "2026-12-26";
const DISMISS_KEY = "gp-swap-topbar-dismissed";

function dismissedBefore(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * A thin blush bar above the homepage header that points to GiftSwapper
 * (/gift-swap). A plain link on purpose: /gift-swap is served by the worker
 * from the swap app, so it needs a full page load, not this app's router.
 * The x hides it for good on this browser.
 */
export function SwapTopBar() {
  const isMobile = useIsMobile();
  const [hidden, setHidden] = useState(() => typeof window === "undefined" || dismissedBefore());
  const [hover, setHover] = useState(false);
  if (hidden || new Date().toISOString().slice(0, 10) >= SHOW_UNTIL) return null;

  const dismiss = () => {
    setHidden(true);
    track("gift_swap_topbar_dismiss");
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* private mode: it just comes back next visit */
    }
  };

  return (
    <aside
      aria-label="Announcement"
      style={{
        position: "relative",
        zIndex: 51,
        background: "#FBE0D6",
        color: "#231410",
        borderBottom: "1px solid rgba(35,20,16,0.06)",
        fontFamily: "Geist, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: isMobile ? "9px 44px 9px 20px" : "10px 56px",
          textAlign: "center",
          fontSize: isMobile ? 13 : 14,
          lineHeight: 1.4,
        }}
      >
        <a
          href="/gift-swap"
          onClick={() => track("gift_swap_click", { from: "topbar" })}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          style={{
            color: "inherit",
            textDecoration: hover ? "underline" : "none",
            textUnderlineOffset: 3,
          }}
        >
          <strong style={{ fontWeight: 600 }}>New:</strong> Try GiftSwapper for your Secret Santa →
        </a>
      </div>
      <button
        type="button"
        aria-label="Hide this message"
        onClick={dismiss}
        style={{
          position: "absolute",
          top: "50%",
          right: isMobile ? 8 : 16,
          transform: "translateY(-50%)",
          width: 32,
          height: 32,
          display: "grid",
          placeItems: "center",
          border: "none",
          borderRadius: 999,
          background: "transparent",
          color: "rgba(35,20,16,0.55)",
          cursor: "pointer",
          padding: 0,
        }}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
}
