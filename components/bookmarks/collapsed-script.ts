/**
 * The blocking script that re-applies the remembered bookmark bar state before
 * the first paint. Rendered once, in <head>, by app/layout.tsx. What it is for
 * is in collapsed-state.ts.
 *
 * NEVER ADD "use client" HERE. A value the layout takes from a client file is
 * sent to the browser as a reference to that file's JavaScript, so <head> could
 * not finish hydrating until several chunks had loaded. React 19 loses its
 * place in the page when that happens, reports error 418 and draws the whole
 * page again (react issue 37551, found here 2026-12-27).
 */

export const BOOKMARK_BAR_STORAGE_KEY = "ffbeacon:bookmark-bar-collapsed";

/**
 * The bar starts OPEN. Only an explicit "1" minimizes it, so a reader who has
 * never touched the tab sees their bookmarks rather than a closed strip they
 * have to discover.
 */
export const BOOKMARK_BAR_INIT_SCRIPT = `(function(){try{var v=localStorage.getItem(${JSON.stringify(
  BOOKMARK_BAR_STORAGE_KEY,
)});document.documentElement.dataset.bookmarkBar=v==="1"?"collapsed":"open";}catch(e){document.documentElement.dataset.bookmarkBar="open";}})();`;
