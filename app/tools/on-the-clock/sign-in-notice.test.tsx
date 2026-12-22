import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { onTheClockLoginHref, SignInNotice } from "./sign-in-notice";

const PLAIN = "/login?next=%2Ftools%2Fon-the-clock";

describe("onTheClockLoginHref", () => {
  it("comes back to the tool", () => {
    expect(onTheClockLoginHref(undefined)).toBe(PLAIN);
  });

  it("keeps a valid username", () => {
    expect(onTheClockLoginHref("Some_Manager")).toBe(
      "/login?next=%2Ftools%2Fon-the-clock%3Fusername%3Dsome_manager",
    );
  });

  it("drops a bad or repeated username", () => {
    expect(onTheClockLoginHref("a&next=//evil.example")).toBe(PLAIN);
    expect(onTheClockLoginHref("x".repeat(33))).toBe(PLAIN);
    expect(onTheClockLoginHref(["one", "two"])).toBe(PLAIN);
  });

  it("keeps a valid league and view and drops the rest", () => {
    expect(onTheClockLoginHref("abc", "123", "history")).toBe(
      `/login?next=${encodeURIComponent("/tools/on-the-clock?username=abc&league=123&view=history")}`,
    );
    expect(onTheClockLoginHref(undefined, "123", "nope")).toBe(
      `/login?next=${encodeURIComponent("/tools/on-the-clock?league=123")}`,
    );
    expect(onTheClockLoginHref(undefined, "1&next=//evil.example", "")).toBe(PLAIN);
    expect(onTheClockLoginHref(undefined, ["1", "2"], ["pick"])).toBe(PLAIN);
  });
});

describe("SignInNotice", () => {
  it("has an h2 and both ways in", () => {
    const html = renderToStaticMarkup(<SignInNotice username="abc" />);
    expect(html).toContain("<h2");
    expect(html).not.toContain("<h1");
    expect(html).toContain("Free account needed");
    expect(html).toContain("Create a free account");
    expect(html).toContain(">Sign in</a>");
    expect(html).toContain("username%3Dabc");
  });
});
