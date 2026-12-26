import { describe, expect, it } from "vitest";
import {
  isExistingAccountError,
  LOGIN_ERROR_MESSAGES,
  loginErrorCodeFor,
  loginErrorMessage,
  loginFormErrorMessage,
  loginReturnCodeFor,
} from "./login-errors";
import { connectReturnCodeFor, connectReturnMessage } from "./account-error-messages";

describe("loginErrorMessage", () => {
  it("returns the fixed message for each known code", () => {
    for (const [code, message] of Object.entries(LOGIN_ERROR_MESSAGES)) {
      expect(loginErrorMessage(code)).toBe(message);
    }
  });

  it("never echoes an unknown value from the URL", () => {
    const planted = "Your account is locked. Call 555 0100 to restore it.";
    expect(loginErrorMessage(planted)).toBe(LOGIN_ERROR_MESSAGES.auth_failed);
    expect(loginErrorMessage("toString")).toBe(LOGIN_ERROR_MESSAGES.auth_failed);
    expect(loginErrorMessage("__proto__")).toBe(LOGIN_ERROR_MESSAGES.auth_failed);
    expect(loginErrorMessage(undefined)).toBe(LOGIN_ERROR_MESSAGES.auth_failed);
  });
});

describe("loginErrorCodeFor", () => {
  it("maps stale-link auth codes to link_expired", () => {
    expect(loginErrorCodeFor({ code: "otp_expired" })).toBe("link_expired");
    expect(loginErrorCodeFor({ code: "flow_state_not_found" })).toBe("link_expired");
  });

  it("says which browser to use when the code verifier is not there", () => {
    expect(loginErrorCodeFor({ code: "pkce_code_verifier_not_found" })).toBe("other_browser");
    expect(loginErrorMessage("other_browser")).toContain("only works in the browser that started it");
    expect(loginErrorMessage("other_browser")).toContain("request a new one below");
    // The old link is spent by the time this shows, so it is not offered again.
    expect(loginErrorMessage("other_browser")).not.toContain("open it");
    expect(loginErrorMessage("other_browser")).toContain("sign in with your password");
  });

  it("maps everything else to the generic code, ignoring the message", () => {
    expect(loginErrorCodeFor({ code: "something_new" })).toBe("auth_failed");
    expect(loginErrorCodeFor({})).toBe("auth_failed");
    expect(loginErrorCodeFor(null)).toBe("auth_failed");
    const withMessage = { code: undefined, message: "otp_expired" } as { code?: unknown };
    expect(loginErrorCodeFor(withMessage)).toBe("auth_failed");
  });

  it("only ever produces a code the login form knows", () => {
    for (const input of [{ code: "otp_expired" }, { code: "x" }, null]) {
      expect(Object.keys(LOGIN_ERROR_MESSAGES)).toContain(loginErrorCodeFor(input));
    }
  });
});

describe("what a provider sends back", () => {
  it("calls only a plain access_denied a cancel", () => {
    expect(loginReturnCodeFor("access_denied", null)).toBe("canceled");
    expect(loginReturnCodeFor("access_denied", "otp_expired")).toBe("link_expired");
    expect(loginReturnCodeFor("access_denied", "signup_disabled")).toBe("auth_failed");
    expect(loginReturnCodeFor("server_error", null)).toBe("auth_failed");
  });

  it("maps a failed connect to the fixed account sentences", () => {
    expect(connectReturnCodeFor("access_denied", null)).toBe("canceled");
    expect(connectReturnCodeFor("server_error", "identity_already_exists")).toBe("in_use");
    expect(connectReturnCodeFor("server_error", null)).toBe("failed");
    expect(connectReturnMessage("canceled")).toBe(
      "Connecting the account was canceled. Nothing changed.",
    );
    expect(connectReturnMessage("Call 555 0100")).toBeNull();
    expect(connectReturnMessage("toString")).toBeNull();
  });
});

describe("loginFormErrorMessage", () => {
  const methods = ["provider", "link", "signin", "signup"] as const;

  it("never shows the service's own wording", () => {
    for (const method of methods) {
      const shown = loginFormErrorMessage(
        { code: "something_new", message: "Database error saving new user" } as { code: string },
        method,
      );
      expect(shown).toMatch(/^We could not /);
      expect(shown).not.toContain("Check your email");
      expect(shown).not.toContain("Database");
    }
  });

  it("keeps the causes that need a different next step", () => {
    const say = (code: string) => loginFormErrorMessage({ code }, "signin");
    expect(say("email_not_confirmed")).toContain("not confirmed");
    expect(say("over_request_rate_limit")).toContain("Too many tries");
    expect(say("over_email_send_rate_limit")).toContain("Too many tries");
    expect(say("validation_failed")).toBe("Enter a valid email address.");
    expect(say("email_address_invalid")).toBe("Enter a valid email address.");
    expect(say("invalid_credentials")).toContain("Check your email and password");
    expect(say("user_banned")).toBe(say("invalid_credentials"));
    for (const code of ["unexpected_failure", "request_timeout", ""]) {
      expect(say(code)).toBe("We could not sign you in. Try again in a minute.");
    }
    expect(say("weak_password")).toContain("too weak");
    expect(loginFormErrorMessage({ name: "AuthRetryableFetchError" }, "signin")).toContain(
      "Check your connection",
    );
  });

  it("does not blame the email address when a provider sign-in is refused", () => {
    expect(loginFormErrorMessage({ code: "validation_failed" }, "provider")).toContain(
      "could not start",
    );
  });

  it("knows a sign-up refused for a taken address", () => {
    expect(isExistingAccountError({ code: "user_already_exists" })).toBe(true);
    expect(isExistingAccountError({ code: "email_exists" })).toBe(true);
    expect(isExistingAccountError({ code: "weak_password" })).toBe(false);
  });
});
