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
};

describe("client error email", () => {
  it("says what, where and when in Eastern time, and points at our code", () => {
    const { subject, text, html } = buildClientErrorEmail(alert);
    expect(subject).toContain("/my-beacon/orders/abc");
    expect(text).toContain("hydration error");
    expect(text).toContain("Time: Dec 24, 2026, 12:30 PM EST");
    expect(text).toContain("Browser extension detected: No");
    expect(text).toContain("Browser: Chrome on Windows");
    expect(text).toContain("This looks like our code");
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
