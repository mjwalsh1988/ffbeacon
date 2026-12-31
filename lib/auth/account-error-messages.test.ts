import { describe, expect, it } from "vitest";
import {
  connectErrorMessage,
  disconnectErrorMessage,
  emailChangeErrorMessage,
  emailChangeNotice,
  passwordChangeErrorMessage,
} from "./account-error-messages";

const raw = { code: "unexpected_failure", message: "relation auth.tokens missing" };

describe("emailChangeErrorMessage", () => {
  it("keeps the useful cases", () => {
    expect(emailChangeErrorMessage({ code: "email_exists" })).toBe(
      "That email is already in use.",
    );
    expect(emailChangeErrorMessage({ code: "over_email_send_rate_limit" })).toBe(
      "Too many emails were sent. Wait a few minutes and try again.",
    );
  });

  it("never passes the raw message through", () => {
    expect(emailChangeErrorMessage(raw)).toBe(
      "We could not change your email. Try again.",
    );
  });
});

describe("emailChangeNotice after a failed link", () => {
  it("points at the other message while a change is pending", () => {
    expect(emailChangeNotice("failed", "new@example.com")).toEqual({
      message:
        "That email link has expired or was already used. The message sent to your other address may still need opening. If that one fails too, request the change again below.",
      failed: true,
    });
  });

  it("says to check the address before asking again when nothing is pending", () => {
    expect(emailChangeNotice("failed", null)).toEqual({
      message:
        "That email link has expired or was already used. Check your email address below, and request the change again only if it is still the old one.",
      failed: true,
    });
  });
});

describe("passwordChangeErrorMessage", () => {
  it("tells a leaked password from a weak one", () => {
    expect(
      passwordChangeErrorMessage({ code: "weak_password", reasons: ["pwned"] }),
    ).toContain("data breach");
    expect(
      passwordChangeErrorMessage({ code: "weak_password", reasons: ["length"] }),
    ).toContain("too weak");
  });

  it("names a reused password and falls back plainly", () => {
    expect(passwordChangeErrorMessage({ code: "same_password" })).toContain(
      "already your password",
    );
    expect(passwordChangeErrorMessage(raw)).toBe(
      "We could not change your password. Try again.",
    );
  });
});

describe("connect and disconnect", () => {
  it("maps the known codes and falls back plainly", () => {
    expect(connectErrorMessage({ code: "identity_already_exists" }, "Google")).toContain(
      "already connected",
    );
    expect(connectErrorMessage(raw, "Discord")).toBe(
      "We could not connect Discord. Try again.",
    );
    expect(disconnectErrorMessage({ code: "single_identity_not_deletable" })).toBe(
      "Connect another provider first.",
    );
    expect(disconnectErrorMessage(raw)).toBe(
      "We could not disconnect that account. Try again.",
    );
  });
});
