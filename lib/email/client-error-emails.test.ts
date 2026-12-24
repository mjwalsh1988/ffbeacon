import { describe, expect, it } from "vitest";
import {
  browserName,
  buildClientErrorEmail,
  buildClientErrorLimitEmail,
  type ClientErrorAlert,
} from "./client-error-emails";

const alert: ClientErrorAlert = {
  kind: "hydration",
  message: "Minified React error #418 <b>",
  path: "/my-beacon/orders/abc",
  occurredAt: "2026-12-24T17:30:00Z",
  extensionDetected: false,
  extensionIds: [],
  unexpectedTags: [],
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
  suppressed: 0,
  unsentLastDay: 0,
  outsideScript: false,
  rebuilt: null,
  translated: false,
};

describe("client error email", () => {
  it("says what, where and when in Eastern time, and points at our code", () => {
    const { subject, text, html } = buildClientErrorEmail(alert);
    expect(subject).toContain("/my-beacon/orders/abc");
    expect(text).toContain("hydration error");
    expect(text).toContain("Time: Dec 24, 2026, 12:30 PM EST");
    expect(text).toContain("Browser extension detected: No");
    expect(text).toContain("Browser: Chrome on Windows");
    expect(text).toContain("This may be our code");
    expect(text).toContain("Part of the page rebuilt: Not captured");
    expect(text).toContain("Page being translated: No");
    expect(text).not.toContain("without an email");
    expect(html).toContain("&lt;b&gt;");
  });

  it("names the extension and the suppressed repeats", () => {
    const { text } = buildClientErrorEmail({
      ...alert,
      extensionDetected: true,
      extensionIds: ["abcdef"],
      unexpectedTags: ["loom-bar"],
      suppressed: 3,
    });
    expect(text).toContain("Extension ids: abcdef");
    expect(text).toContain("Unexpected tags: loom-bar");
    expect(text).toContain("This looks like a browser extension");
    expect(text).toContain("3 other times");
  });

  it("says which part of the page was rebuilt and where the two sides differ", () => {
    const { text } = buildClientErrorEmail({
      ...alert,
      rebuilt: {
        where: ["main", "article.sheet"],
        server: ["section.old"],
        browser: ["section.new"],
        difference: { path: ["section.new", "ul"], server: "none", browser: "li.row" },
      },
    });
    expect(text).toContain("Part of the page rebuilt: main, then article.sheet");
    expect(text).toContain("Server sent: section.old");
    expect(text).toContain("Browser built: section.new");
    expect(text).toContain(
      "First difference: Inside section.new, then ul: the server sent nothing, the browser built li.row.",
    );
  });

  it("says so when the elements match, and when the page was being translated", () => {
    const { text } = buildClientErrorEmail({
      ...alert,
      translated: true,
      rebuilt: { where: [], server: ["p"], browser: ["p"], difference: null },
    });
    expect(text).toContain("Part of the page rebuilt: The top of the page");
    // Not "the elements are the same": the comparison stops at a budget.
    expect(text).toContain("No difference found in the elements compared.");
    expect(text).toContain("or further down the page.");
    expect(text).toContain("Translation rewrites the page and may be the cause");
    expect(text).toContain("Page being translated: Yes");
    expect(text).not.toContain("our code");
  });

  it("does not blame translation for an error that is not a hydration error", () => {
    const { text } = buildClientErrorEmail({ ...alert, kind: "rejection", translated: true });
    expect(text).not.toContain("may be the cause");
    expect(text).toContain("This may be our code");
    expect(text).toContain("Page being translated: Yes");
  });

  it("leaves the rebuilt rows out of an error that is not a hydration error", () => {
    const { text } = buildClientErrorEmail({ ...alert, kind: "error" });
    expect(text).not.toContain("Part of the page rebuilt");
  });

  it("blames an outside script instead of our code", () => {
    const { text } = buildClientErrorEmail({ ...alert, outsideScript: true, unsentLastDay: 7 });
    expect(text).toContain("This came from an outside script.");
    expect(text).not.toContain("our code");
    expect(text).toContain("no email, all errors: 7.");
  });

  it("says the daily limit was reached", () => {
    const { text } = buildClientErrorLimitEmail({ occurredAt: alert.occurredAt, unsent: 12 });
    expect(text).toContain("Daily limit reached, more errors are in the table.");
    expect(text).toContain("Dec 24, 2026, 12:30 PM EST");
    expect(text).toContain("all errors: 12.");
  });

  it("names common browsers", () => {
    expect(browserName("Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1")).toBe("Safari on iOS");
    expect(browserName("")).toBe("Unknown browser on unknown system");
  });
});
