import { describe, expect, it } from "vitest";
import { mailtoHref } from "./mailto";

describe("mailtoHref", () => {
  it("keeps an ordinary address readable", () => {
    expect(mailtoHref("reader@example.com")).toBe("mailto:reader@example.com");
  });

  it("does not let the address add recipients or text", () => {
    expect(mailtoHref("a@example.com?bcc=x%40example.com")).not.toContain("?");
    const before = mailtoHref("a%40b.com?cc=x&body=hi@example.com");
    expect(before).not.toContain("?");
    expect(before).not.toContain("&");
    expect(before).toContain("a%2540b.com%3Fcc%3Dx%26body%3Dhi@example.com");
  });

  it("adds the subject as the only header", () => {
    expect(mailtoHref("a?bcc=x@example.com", "Your message")).toBe(
      "mailto:a%3Fbcc%3Dx@example.com?subject=Your%20message",
    );
  });
});
