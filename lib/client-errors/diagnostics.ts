/**
 * What a browser error report may contain, and nothing else.
 *
 * Shared by the browser (instrumentation-client.ts) and the server
 * (app/api/client-errors/route.ts), so this file has no imports: every byte of
 * it ships to every page.
 *
 * The report is an allow list. It never carries page text, form values, the
 * query string, cookies or storage. Every string is capped, and anything that
 * reads like a query string or an email address is cut out of it.
 */

export const REPORT_CAPS = {
  message: 500,
  stackLines: 6,
  stackLine: 200,
  stack: 1200,
  path: 300,
  listItems: 10,
  extensionId: 64,
  tag: 60,
  /** One element named as its tag and a few class names. */
  descriptor: 80,
  descriptorItems: 8,
  /** Elements compared when looking for the first difference. */
  rebuiltWalk: 3000,
  /** The largest body the route reads. */
  bodyBytes: 12_288,
  /** Reports per page load. */
  perLoad: 3,
  /** And of errors that are not ours, counted apart. */
  noisePerLoad: 1,
} as const;

export const CLIENT_ERROR_ENDPOINT = "/api/client-errors";

export type ClientErrorPayload = {
  kind: "error" | "rejection";
  message: string;
  stack: string;
  path: string;
  extension: { detected: boolean; ids: string[] };
  htmlTags: string[];
  bodyTags: string[];
  foreignScripts: number;
  viewportWidth: number;
  msSinceStart: number;
  /** The part of the page React threw away and built again, when it did. */
  rebuilt: RebuiltReport | null;
  /** The browser was translating the page, which rewrites it. */
  translated: boolean;
};

/**
 * Which part of the page was rebuilt after a hydration error. Every string is
 * an element named as its tag and up to three class names. No text, no
 * attribute values.
 */
export type RebuiltReport = {
  /** The element the rebuilt part sits in, outermost ancestor first. */
  where: string[];
  /** The top elements the server sent, which were removed. */
  server: string[];
  /** The top elements the browser built in their place. */
  browser: string[];
  /** The first place the two differ. Null when the elements are the same. */
  difference: { path: string[]; server: string; browser: string } | null;
};

/** The parts of a DOM element this file reads. */
export type ElementLike = {
  tagName: string;
  className?: unknown;
  children: ArrayLike<ElementLike>;
  parentElement?: ElementLike | null;
};

/** The parts of a MutationRecord this file reads. */
export type MutationLike = {
  target: unknown;
  removedNodes: ArrayLike<unknown>;
  addedNodes: ArrayLike<unknown>;
};

/** What the browser reads off the page at the moment of an error. */
export type PageSnapshot = {
  pathname: string;
  origin: string;
  /** Tag names of the direct children of the html element, in order. */
  htmlChildTags: string[];
  bodyChildTags: string[];
  /** src and href values that point into an extension. */
  extensionUrls: string[];
  scriptUrls: string[];
  viewportWidth: number;
  msSinceStart: number;
  /** Page changes not yet delivered to the observer: the commit in progress. */
  pendingMutations: MutationLike[];
  /** The class attribute of the html element. */
  htmlClassName: string;
};

const EXTENSION_URL = /^(?:chrome-extension|moz-extension|safari-web-extension|webkit-masked-url):\/\/([a-z0-9-]*)/i;

/** The only tag names a report may carry. The route accepts nothing else. */
export const TAG_PATTERN = /^[a-z0-9:._-]+$/i;

/** Custom elements the framework or our host adds to the body itself. */
const OWN_BODY_ELEMENTS = new Set(["next-route-announcer", "nextjs-portal", "vercel-live-feedback"]);

/**
 * Control characters and line breaks become a space, so a message cannot fake
 * lines in an email. Half a surrogate pair is removed: Postgres refuses it.
 */
function printable(text: string): string {
  return text.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").replace(/\p{Cs}/gu, "");
}

/** Cap a string without leaving half a surrogate pair at the cut. */
function cut(text: string, length: number): string {
  return text.slice(0, length).replace(/\p{Cs}/gu, "");
}

/**
 * A public draft card's address opens the card, and a mock draft room's is its
 * invite link, so a report never carries the token or the code.
 */
function maskAddressKeys(text: string): string {
  return text
    .replace(/\/draft-card\/[^\s/?#"'()<>:]+/g, "/draft-card/[token]")
    .replace(/\/mock-draft\/[0-9a-z]{10}(?![0-9a-z])/g, "/mock-draft/[code]");
}

/**
 * Cut query strings, fragments and email addresses out of free text. React's
 * own error page link keeps its arguments: they say what did not match.
 */
export function scrubText(text: string): string {
  return maskAddressKeys(printable(text))
    .replace(/[^\s"'()<>]+/g, (token) => {
      if (token.startsWith("https://react.dev/errors/")) return token;
      const at = token.search(/[?#]/);
      if (at < 0) return token;
      const before = token.slice(0, at);
      const after = token.slice(at);
      if (!before.includes("/") && !after.includes("=")) return token;
      // A script URL ends ":line:column" after its query. That part stays.
      return before + (/(?::\d+){1,2}$/.exec(after)?.[0] ?? "");
    })
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]");
}

export function capMessage(message: string): string {
  return cut(scrubText(message.slice(0, REPORT_CAPS.message * 2)), REPORT_CAPS.message);
}

export function capStack(stack: string): string {
  const lines = stack
    .slice(0, REPORT_CAPS.stack * 4)
    .split("\n")
    .slice(0, REPORT_CAPS.stackLines)
    .map((line) => cut(scrubText(line), REPORT_CAPS.stackLine));
  return cut(lines.join("\n"), REPORT_CAPS.stack);
}

export function extensionIds(urls: string[]): string[] {
  const ids = new Set<string>();
  for (const url of urls) {
    const id = EXTENSION_URL.exec(url)?.[1];
    if (id) ids.add(id.slice(0, REPORT_CAPS.extensionId));
  }
  return [...ids].slice(0, REPORT_CAPS.listItems);
}

/** Children of html other than head and body. Ones ahead of head say so. */
export function unexpectedHtmlTags(tags: string[]): string[] {
  const lower = tags.map((tag) => tag.toLowerCase());
  const head = lower.indexOf("head");
  return lower
    .flatMap((tag, i) => {
      if (tag === "head" || tag === "body") return [];
      return [(i < head ? `before-head:${tag}` : tag).slice(0, REPORT_CAPS.tag)];
    })
    .filter((tag) => TAG_PATTERN.test(tag))
    .slice(0, REPORT_CAPS.listItems);
}

/** Custom elements in the body that we did not put there. */
export function unexpectedBodyTags(tags: string[]): string[] {
  const found = tags
    .map((tag) => tag.toLowerCase())
    .filter((tag) => tag.includes("-") && !OWN_BODY_ELEMENTS.has(tag) && TAG_PATTERN.test(tag))
    .map((tag) => tag.slice(0, REPORT_CAPS.tag));
  return [...new Set(found)].slice(0, REPORT_CAPS.listItems);
}

/** The only characters an element descriptor may carry. The route accepts nothing else. */
export const DESCRIPTOR_PATTERN = /^[a-z0-9:._\-[\]/%()#,!]+$/i;

/** Stands for "no element here" on one side of a difference. */
export const NO_ELEMENT = "none";

/** Tags that are never part of what a reader sees rebuilt. */
const NOT_CONTENT = new Set(["script", "template", "style", "link", "meta"]);

function isElement(node: unknown): node is ElementLike {
  return (
    typeof node === "object" &&
    node !== null &&
    (node as { nodeType?: unknown }).nodeType === 1 &&
    typeof (node as { tagName?: unknown }).tagName === "string"
  );
}

/** An element as its tag and up to three class names: "div.ss-chrome.flex". */
export function describeElement(element: ElementLike): string {
  const tag = element.tagName.toLowerCase();
  if (!DESCRIPTOR_PATTERN.test(tag)) return "unknown";
  const classes =
    typeof element.className === "string"
      ? element.className
          .split(/\s+/)
          .filter((name) => name.length > 0 && name.length <= 40 && DESCRIPTOR_PATTERN.test(name))
          .slice(0, 3)
      : [];
  return [tag, ...classes].join(".").slice(0, REPORT_CAPS.descriptor);
}

function contentChildren(element: ElementLike): ElementLike[] {
  return Array.from(element.children).filter(
    (child) => !NOT_CONTENT.has(child.tagName.toLowerCase()),
  );
}

/**
 * The first place two lists of elements differ by tag, walking down in step.
 * Class names are not compared: React does not treat them as a mismatch.
 */
export function firstDifference(
  server: ElementLike[],
  browser: ElementLike[],
  path: string[] = [],
  budget: { left: number } = { left: REPORT_CAPS.rebuiltWalk },
): RebuiltReport["difference"] {
  const length = Math.max(server.length, browser.length);
  for (let i = 0; i < length; i += 1) {
    if (budget.left <= 0) return null;
    budget.left -= 1;
    const a = server[i];
    const b = browser[i];
    if (!a || !b || a.tagName.toLowerCase() !== b.tagName.toLowerCase()) {
      return {
        path: path.slice(-REPORT_CAPS.descriptorItems),
        server: a ? describeElement(a) : NO_ELEMENT,
        browser: b ? describeElement(b) : NO_ELEMENT,
      };
    }
    const deeper = firstDifference(
      contentChildren(a),
      contentChildren(b),
      [...path, describeElement(b)],
      budget,
    );
    if (deeper) return deeper;
  }
  return null;
}

/**
 * Read which part of the page was rebuilt out of the page changes made in the
 * commit that reported a hydration error: the parent that lost the most
 * elements, what it lost and what it was given.
 */
export function rebuiltFrom(records: MutationLike[]): RebuiltReport | null {
  const byTarget = new Map<unknown, { removed: ElementLike[]; added: ElementLike[] }>();
  for (const record of records) {
    let entry = byTarget.get(record.target);
    if (!entry) {
      entry = { removed: [], added: [] };
      byTarget.set(record.target, entry);
    }
    for (const node of Array.from(record.removedNodes)) {
      if (isElement(node) && !NOT_CONTENT.has(node.tagName.toLowerCase())) entry.removed.push(node);
    }
    for (const node of Array.from(record.addedNodes)) {
      if (isElement(node) && !NOT_CONTENT.has(node.tagName.toLowerCase())) entry.added.push(node);
    }
  }
  let target: unknown = null;
  let found: { removed: ElementLike[]; added: ElementLike[] } | null = null;
  for (const [key, entry] of byTarget) {
    // An element put back where it was removed from was moved, not rebuilt.
    const kept = new Set(entry.added.filter((node) => entry.removed.includes(node)));
    const rebuilt = {
      removed: entry.removed.filter((node) => !kept.has(node)),
      added: entry.added.filter((node) => !kept.has(node)),
    };
    if (rebuilt.removed.length > (found?.removed.length ?? 0)) {
      target = key;
      found = rebuilt;
    }
  }
  if (!found) return null;
  const { removed, added } = found;

  const where: string[] = [];
  let ancestor = isElement(target) ? target : null;
  while (ancestor && where.length < REPORT_CAPS.descriptorItems) {
    where.unshift(describeElement(ancestor));
    ancestor = ancestor.parentElement ?? null;
  }
  return {
    where,
    server: removed.slice(0, REPORT_CAPS.descriptorItems).map(describeElement),
    browser: added.slice(0, REPORT_CAPS.descriptorItems).map(describeElement),
    difference: firstDifference(removed, added),
  };
}

/** Chrome and Edge mark the html element while they translate a page. */
export function isTranslated(htmlClassName: string): boolean {
  return /(?:^|\s)translated-(?:ltr|rtl)(?:\s|$)/.test(htmlClassName);
}

function foreignScriptCount(urls: string[], origin: string): number {
  let count = 0;
  for (const url of urls) {
    try {
      if (new URL(url, origin).origin !== origin) count += 1;
    } catch {
      count += 1;
    }
  }
  return Math.min(count, 1000);
}

function wholeNumber(value: number, max: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(Math.round(value), 0), max) : 0;
}

export function buildClientReport(
  error: { kind: "error" | "rejection"; message: string; stack: string },
  page: PageSnapshot,
): ClientErrorPayload {
  return {
    kind: error.kind,
    message: capMessage(error.message) || "Unknown error",
    stack: capStack(error.stack),
    path: maskAddressKeys(page.pathname.split(/[?#]/)[0] || "/").slice(0, REPORT_CAPS.path),
    extension: {
      detected: page.extensionUrls.some((url) => EXTENSION_URL.test(url)),
      ids: extensionIds(page.extensionUrls),
    },
    htmlTags: unexpectedHtmlTags(page.htmlChildTags),
    bodyTags: unexpectedBodyTags(page.bodyChildTags),
    foreignScripts: foreignScriptCount(page.scriptUrls, page.origin),
    viewportWidth: wholeNumber(page.viewportWidth, 100_000),
    msSinceStart: wholeNumber(page.msSinceStart, 86_400_000),
    // Only a hydration error rebuilds part of the page. For any other error
    // the pending changes are whatever the page happened to be doing.
    rebuilt: isHydrationMessage(error.message) ? rebuiltFrom(page.pendingMutations) : null,
    translated: isTranslated(page.htmlClassName),
  };
}

export type NoiseReason = "extension_stack" | "script_error" | "browser_notice";

const STACK_URL = /[a-z][a-z0-9+.-]*:\/\/[^\s)]*/gi;

/** True when the stack names script URLs and none is on our own host. */
export function isOutsideScript(stack: string, siteHost: string): boolean {
  const urls = stack.match(STACK_URL) ?? [];
  return (
    urls.length > 0 &&
    urls.every((url) => {
      try {
        return new URL(url).host !== siteHost;
      } catch {
        return true;
      }
    })
  );
}

/** Errors that are not ours. They are stored, and the owner is not emailed. */
export function classifyNoise(message: string, stack: string): NoiseReason | null {
  const urls = stack.match(STACK_URL) ?? [];
  if (urls.length > 0 && urls.every((url) => EXTENSION_URL.test(url))) return "extension_stack";
  if (/^script error\.?$/i.test(message.trim()) && !stack.trim()) return "script_error";
  // Chrome's layout warning, raised as an error event with nothing behind it.
  if (/^ResizeObserver loop/i.test(message.trim())) return "browser_notice";
  return null;
}

export function isHydrationMessage(message: string): boolean {
  return /Minified React error #(418|422|423|425)\b|hydrat/i.test(message);
}

/**
 * Turn an error into at most one send: three a page load, never the same
 * message twice, and never a throw. Errors that are not ours have an allowance
 * of one, so they cannot use up the three.
 */
export function createReporter(deps: {
  snapshot: () => PageSnapshot;
  send: (body: string) => void;
}): (kind: "error" | "rejection", message: string, stack: string) => void {
  const seen = new Set<string>();
  let ours = 0;
  let noise = 0;
  return (kind, message, stack) => {
    try {
      const key = message.slice(0, REPORT_CAPS.message);
      if (seen.has(key)) return;
      if (classifyNoise(capMessage(message), capStack(stack))) {
        if (noise >= REPORT_CAPS.noisePerLoad) return;
        noise += 1;
      } else {
        if (ours >= REPORT_CAPS.perLoad) return;
        ours += 1;
      }
      seen.add(key);
      deps.send(JSON.stringify(buildClientReport({ kind, message, stack }, deps.snapshot())));
    } catch {
      // Reporting an error must never cause one.
    }
  };
}
