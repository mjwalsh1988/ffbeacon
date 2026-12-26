import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  decodeEmailLink,
  emailLinkNext,
  encodeEmailLink,
  isTokenRefusal,
} from "./email-link";

const TOKEN = "pkce_" + "a1".repeat(28);
const BACK = "https://ffbeacon.com/auth/callback?next=";

describe("encodeEmailLink and decodeEmailLink", () => {
  it("round trips the sign-in link types", () => {
    for (const type of ["email", "magiclink", "signup"]) {
      expect(decodeEmailLink(encodeEmailLink(TOKEN, type))).toEqual({ type, token: TOKEN });
    }
  });

  it("refuses other types and anything not shaped like a token", () => {
    for (const type of ["recovery", "invite", "email_change", "", null]) {
      expect(encodeEmailLink(TOKEN, type)).toBeNull();
    }
    for (const token of ["", "short", "<script>".repeat(5), "a".repeat(129), null]) {
      expect(encodeEmailLink(token, "email")).toBeNull();
    }
    expect(decodeEmailLink(`email.${TOKEN}.extra`)).toBeNull();
    expect(decodeEmailLink(undefined)).toBeNull();
  });
});

describe("emailLinkNext", () => {
  const next = "/leagues/1?give=a&get=b";
  const asked = `${BACK}${encodeURIComponent(next)}`;

  it("reads the path from the button's encoded address and from the plain printed one", () => {
    expect(emailLinkNext(`?type=email&redirect_to=${encodeURIComponent(asked)}`)).toBe(next);
    expect(emailLinkNext(`?type=email&redirect_to=${asked}`)).toBe(next);
  });

  it("keeps nothing that leaves the site or is not there", () => {
    for (const search of [
      "",
      "?type=email",
      "?redirect_to=",
      "?redirect_to=https://ffbeacon.com",
      `?redirect_to=${BACK}${encodeURIComponent("//evil.example")}`,
      `?redirect_to=${BACK}${encodeURIComponent("https://evil.example/x")}`,
      "?redirect_to=%E0%A4%A",
    ]) {
      expect(emailLinkNext(search), search).toBeNull();
    }
  });
});

describe("isTokenRefusal", () => {
  it("is only Supabase turning the token down", () => {
    expect(isTokenRefusal({ status: 403 })).toBe(true);
    for (const error of [{ status: 429 }, { status: 500 }, {}, null]) {
      expect(isTokenRefusal(error)).toBe(false);
    }
  });
});

describe("the built email templates", () => {
  const read = (slug: string) =>
    readFileSync(path.join(process.cwd(), "data", "auth-email-templates", `${slug}.html`), "utf8");
  const LINK =
    "https://ffbeacon.com/auth/callback/email?token_hash={{ .TokenHash }}&amp;type=email&amp;redirect_to={{ .RedirectTo }}";

  it("send the sign-in and confirm sign up links to the token page, button and printed address", () => {
    for (const slug of ["magic-link-or-otp", "confirm-sign-up"]) {
      const html = read(slug);
      expect(html.split(LINK).length - 1, slug).toBe(2);
      expect(html, slug).not.toContain("ConfirmationURL");
    }
  });
});
