/**
 * The disposable mail domain matcher: whole labels from the right, any case,
 * and never a lookalike.
 */

import { describe, expect, it } from "vitest";
import { DISPOSABLE_EMAIL_DOMAINS } from "@/lib/account-tracking/disposable-email-domains";
import {
  emailDomainOf,
  isDisposableEmail,
  isDisposableEmailDomain,
} from "@/lib/account-tracking/email-domain";

describe("the disposable domain list", () => {
  it("holds a few hundred lowercase domains with no duplicates", () => {
    expect(DISPOSABLE_EMAIL_DOMAINS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(DISPOSABLE_EMAIL_DOMAINS).size).toBe(DISPOSABLE_EMAIL_DOMAINS.length);
    for (const domain of DISPOSABLE_EMAIL_DOMAINS) {
      expect(domain).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    }
  });

  it("does not list the mail providers real people use", () => {
    for (const real of [
      "gmail.com",
      "googlemail.com",
      "outlook.com",
      "hotmail.com",
      "live.com",
      "yahoo.com",
      "icloud.com",
      "me.com",
      "aol.com",
      "proton.me",
      "protonmail.com",
      "comcast.net",
      "fastmail.com",
      "gmx.com",
    ]) {
      expect(isDisposableEmailDomain(real)).toBe(false);
    }
  });
});

describe("emailDomainOf", () => {
  it("returns the lowercase domain after the last @", () => {
    expect(emailDomainOf("Someone@Example.COM")).toBe("example.com");
    expect(emailDomainOf('"odd@local"@mailinator.com')).toBe("mailinator.com");
    expect(emailDomainOf("a@b.example.org.")).toBe("b.example.org");
  });

  it("returns null when there is no usable domain", () => {
    expect(emailDomainOf(null)).toBeNull();
    expect(emailDomainOf(undefined)).toBeNull();
    expect(emailDomainOf("")).toBeNull();
    expect(emailDomainOf("no-at-sign")).toBeNull();
    expect(emailDomainOf("@example.com")).toBeNull();
    expect(emailDomainOf("someone@")).toBeNull();
    expect(emailDomainOf("someone@exa mple.com")).toBeNull();
  });
});

describe("isDisposableEmailDomain", () => {
  it("matches a listed domain", () => {
    expect(isDisposableEmailDomain("mailinator.com")).toBe(true);
    expect(isDisposableEmailDomain("yopmail.com")).toBe(true);
    expect(isDisposableEmailDomain("guerrillamail.com")).toBe(true);
  });

  it("matches in any case and around stray spaces or a trailing dot", () => {
    expect(isDisposableEmailDomain("MAILINATOR.COM")).toBe(true);
    expect(isDisposableEmailDomain("  Mailinator.Com  ")).toBe(true);
    expect(isDisposableEmailDomain("mailinator.com.")).toBe(true);
  });

  it("matches a subdomain of a listed domain, at any depth", () => {
    expect(isDisposableEmailDomain("mx.mailinator.com")).toBe(true);
    expect(isDisposableEmailDomain("a.b.c.yopmail.com")).toBe(true);
  });

  it("does not match a lookalike", () => {
    // A listed name as a prefix or a suffix of another label is another domain.
    expect(isDisposableEmailDomain("xmailinator.com")).toBe(false);
    expect(isDisposableEmailDomain("mailinator.com.example.org")).toBe(false);
    expect(isDisposableEmailDomain("mailinator.co")).toBe(false);
    expect(isDisposableEmailDomain("mailinator-com.example")).toBe(false);
    expect(isDisposableEmailDomain("yopmail.com.au")).toBe(false);
    expect(isDisposableEmailDomain("example.com")).toBe(false);
  });

  it("never matches a bare top level domain or nothing at all", () => {
    expect(isDisposableEmailDomain("com")).toBe(false);
    expect(isDisposableEmailDomain("")).toBe(false);
    expect(isDisposableEmailDomain(null)).toBe(false);
    expect(isDisposableEmailDomain(undefined)).toBe(false);
  });
});

describe("isDisposableEmail", () => {
  it("checks the domain of a whole address", () => {
    expect(isDisposableEmail("throwaway@Mailinator.com")).toBe(true);
    expect(isDisposableEmail("throwaway@inbox.mailinator.com")).toBe(true);
    expect(isDisposableEmail("person@gmail.com")).toBe(false);
    expect(isDisposableEmail("not an address")).toBe(false);
  });
});
