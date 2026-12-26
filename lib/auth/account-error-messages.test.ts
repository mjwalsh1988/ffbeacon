import { describe, expect, it } from "vitest";
import {
  connectErrorMessage,
  disconnectErrorMessage,
  emailChangeErrorMessage,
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
    expect(disconnectErrorMessage({ code: "single_identity_not_deletable" })).toContain(
      "only sign-in method",
    );
    expect(disconnectErrorMessage(raw)).toBe(
      "We could not disconnect that account. Try again.",
    );
  });
});
