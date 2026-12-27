/**
 * Runs in the browser before React hydrates (Next 15.3 and later).
 *
 * Reports uncaught errors, hydration mismatches included, to
 * app/api/client-errors. Next hands React's recoverable errors to
 * window.reportError, which raises the "error" event listened for here; the
 * app router has no separate hook for them.
 *
 * What may be sent is fixed in lib/client-errors/diagnostics.ts.
 */

import {
  CLIENT_ERROR_ENDPOINT,
  createReporter,
  type PageSnapshot,
} from "@/lib/client-errors/diagnostics";

const EXTENSION_SELECTOR = ["chrome-extension:", "moz-extension:", "safari-web-extension:"]
  .flatMap((scheme) => [`[src^="${scheme}"]`, `[href^="${scheme}"]`])
  .join(",");

/**
 * Watches the page for the first two minutes. Hydration is usually done in
 * seconds, but an error from a part made active late can come much later. Its
 * callback keeps nothing: the only records ever read are the ones still
 * waiting when an error is raised, which are the page changes of the commit
 * that reported it. That is how a hydration report can say which part of the
 * page React rebuilt.
 */
let pageChanges: MutationObserver | null = null;

function watchPageChanges(): void {
  if (typeof MutationObserver === "undefined") return;
  pageChanges = new MutationObserver(() => {});
  pageChanges.observe(document, { childList: true, subtree: true });
  setTimeout(() => {
    pageChanges?.disconnect();
    pageChanges = null;
  }, 120_000);
}

function snapshot(): PageSnapshot {
  const extensionUrls = Array.from(document.querySelectorAll(EXTENSION_SELECTOR), (el) =>
    String(el.getAttribute("src") ?? el.getAttribute("href") ?? ""),
  );
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href) extensionUrls.push(sheet.href);
  }
  return {
    pathname: window.location.pathname,
    origin: window.location.origin,
    htmlChildTags: Array.from(document.documentElement.children, (el) => el.tagName),
    bodyChildTags: Array.from(document.body?.children ?? [], (el) => el.tagName),
    extensionUrls,
    scriptUrls: Array.from(document.scripts, (script) => script.src).filter(Boolean),
    viewportWidth: window.innerWidth,
    msSinceStart: performance.now(),
    pendingMutations: pageChanges?.takeRecords() ?? [],
    htmlClassName: String(document.documentElement.getAttribute("class") ?? ""),
  };
}

function send(body: string): void {
  const blob = new Blob([body], { type: "application/json" });
  if (navigator.sendBeacon?.(CLIENT_ERROR_ENDPOINT, blob)) return;
  void fetch(CLIENT_ERROR_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

// Production only: a local dev error is already on the developer's screen.
if (typeof window !== "undefined" && process.env.NODE_ENV === "production") {
  const report = createReporter({ snapshot, send });
  try {
    watchPageChanges();
  } catch {
    // The report goes without the rebuilt part.
  }

  window.addEventListener("error", (event: ErrorEvent) => {
    try {
      const error: unknown = event.error;
      const stack =
        error instanceof Error && error.stack
          ? error.stack
          : event.filename
            ? `${event.filename}:${event.lineno}:${event.colno}`
            : "";
      report("error", event.message || (error instanceof Error ? error.message : ""), stack);
    } catch {
      // Reporting an error must never cause one.
    }
  });

  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
    try {
      const reason: unknown = event.reason;
      // An object that is not an Error is never serialized: it could hold anything.
      const message =
        reason instanceof Error
          ? `${reason.name}: ${reason.message}`
          : typeof reason === "string"
            ? reason
            : "A promise was rejected without an Error";
      report("rejection", message, reason instanceof Error ? (reason.stack ?? "") : "");
    } catch {
      // Reporting an error must never cause one.
    }
  });
}
