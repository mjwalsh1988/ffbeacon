import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isAdminPath,
  isGoogleAnalyticsEnabled,
  isUnmeasuredPath,
  parseAuthEventCookie,
  sectionOf,
  trackEvent,
} from "./analytics";

describe("sectionOf", () => {
  it("names known sections and never passes a handle or an id through", () => {
    expect(sectionOf("/")).toBe("home");
    expect(sectionOf("/leagues/1234567890/teams/4")).toBe("leagues");
    expect(sectionOf("/tools/manager-pulse/somebody")).toBe("tools");
    expect(sectionOf("/jane_smith")).toBe("other");
  });
});

describe("isAdminPath", () => {
  it("covers every admin page and nothing else", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/membership/abc")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
    expect(isAdminPath("/tools/admin")).toBe(false);
  });

  it("sends no event from an admin page", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag, location: { pathname: "/admin/orders" } });
    trackEvent("login", { method: "email" });
    expect(gtag).not.toHaveBeenCalled();
    vi.stubGlobal("window", { gtag, location: { pathname: "/" } });
    trackEvent("login", { method: "email" });
    expect(gtag).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

describe("parseAuthEventCookie", () => {
  it("reads the two events the auth callback writes", () => {
    expect(parseAuthEventCookie("sign_up.google")).toEqual({ name: "sign_up", method: "google" });
    expect(parseAuthEventCookie("login.discord")).toEqual({ name: "login", method: "discord" });
    expect(parseAuthEventCookie("login.email")).toEqual({ name: "login", method: "email" });
  });

  it("ignores anything it did not write", () => {
    expect(parseAuthEventCookie(undefined)).toBeNull();
    expect(parseAuthEventCookie("")).toBeNull();
    expect(parseAuthEventCookie("purchase.google")).toBeNull();
    expect(parseAuthEventCookie("login.")).toBeNull();
    expect(parseAuthEventCookie("login.Google")).toBeNull();
    expect(parseAuthEventCookie("login.someone@example.com")).toBeNull();
    expect(parseAuthEventCookie(`login.${"a".repeat(33)}`)).toBeNull();
  });
});

describe("isGoogleAnalyticsEnabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is on in production only", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isGoogleAnalyticsEnabled()).toBe(true);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(isGoogleAnalyticsEnabled()).toBe(false);
    vi.stubEnv("VERCEL_ENV", "");
    expect(isGoogleAnalyticsEnabled()).toBe(false);
  });
});

describe("isUnmeasuredPath", () => {
  it("covers admin and the draft cards, whose address is the only key to them", () => {
    expect(isUnmeasuredPath("/admin/orders")).toBe(true);
    expect(isUnmeasuredPath(`/draft-card/${"a".repeat(32)}`)).toBe(true);
    expect(isUnmeasuredPath("/draft-cards")).toBe(false);
    expect(isUnmeasuredPath("/tools/mock-draft")).toBe(false);
  });

  it("sends no event from a draft card", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag, location: { pathname: "/draft-card/abc" } });
    trackEvent("login", { method: "email" });
    expect(gtag).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
