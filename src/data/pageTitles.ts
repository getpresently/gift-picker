/**
 * Browser tab and search titles that both the app and the Cloudflare worker
 * (workers-site/index.js) set, so the two never disagree.
 */

/** Matches <title> in index.html (checked by scripts/check-seo.mjs). */
export const HOME_TITLE = "GiftPicker: Free Gift Finder Quiz and Gift Ideas";
export const QUIZ_TITLE = "Gift Finder Quiz: Free 30-Second Gift Ideas";
