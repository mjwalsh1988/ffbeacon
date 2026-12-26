import { describe, expect, it } from "vitest";
import { cleanPublicName, MAX_PUBLIC_NAME_LENGTH } from "./public-name";
import { deriveDisplayName } from "./user-identity";

describe("cleanPublicName", () => {
  it("removes control, direction, zero width and filler characters", () => {
    expect(cleanPublicName("Ad\u{200B}m\u{202E}in\u{0007}\u{3164}")).toBe("Admin");
    expect(cleanPublicName("  Two\t\nwords   here ")).toBe("Two words here");
  });

  it("cuts a long name", () => {
    expect(cleanPublicName("a".repeat(5000))).toHaveLength(MAX_PUBLIC_NAME_LENGTH);
    expect([...cleanPublicName("a" + "\u{0301}".repeat(5000))].length).toBeLessThanOrEqual(80);
  });

  it("keeps a joined emoji and a flag, and never splits one", () => {
    const family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
    const flag = "\u{1F3F4}\u{E0067}\u{E0062}\u{E007F}";
    expect(cleanPublicName(family)).toBe(family);
    expect(cleanPublicName(flag)).toBe(flag);
    expect(cleanPublicName("a".repeat(78) + family)).toBe("a".repeat(78));
    expect(cleanPublicName("a\u{200D}b")).toBe("ab");
  });

  it("is empty when nothing readable is left", () => {
    expect(cleanPublicName("\u{200B}\u{2066}\u{FE0F} ")).toBe("");
    expect(cleanPublicName(null)).toBe("");
  });
});

describe("deriveDisplayName", () => {
  const input = { userId: "u1", metaDisplayName: null, firstName: null, lastName: null, email: null };

  it("falls through a name that cleans to nothing", () => {
    expect(
      deriveDisplayName({ ...input, metaDisplayName: "\u{200B}", firstName: "Sam\u{202E}", lastName: "\u{200B}Lee" }, "public"),
    ).toBe("Sam L.");
    expect(deriveDisplayName({ ...input, metaDisplayName: "\u{200B}" }, "public")).toMatch(/^Scout-/);
  });
});

describe("cleanPublicName, scripts that need a joiner", () => {
  it("keeps a Persian non-joiner and an Indic joiner", () => {
    const persian = "\u{0645}\u{06CC}\u{200C}\u{062E}";
    const indic = "\u{0915}\u{094D}\u{200D}\u{0937}";
    expect(cleanPublicName(persian)).toBe(persian);
    expect(cleanPublicName(indic)).toBe(indic);
    expect(cleanPublicName("a\u{200C}b")).toBe("ab");
  });

  it("cuts stacked marks to four", () => {
    expect(cleanPublicName("a" + "\u{0301}".repeat(70) + "b")).toBe("a" + "\u{0301}".repeat(4) + "b");
  });
});
