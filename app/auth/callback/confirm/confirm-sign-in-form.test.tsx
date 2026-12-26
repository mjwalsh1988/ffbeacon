import {
  active,
  all,
  byRole,
  description,
  fire,
  liveTexts,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_LINK_EXPIRED_MESSAGE,
  EMAIL_LINK_MISSING_MESSAGE,
  EMAIL_LINK_RATE_LIMITED_MESSAGE,
  EMAIL_LINK_UNREACHABLE_MESSAGE,
} from "@/lib/auth/email-link";
import { ConfirmSignInForm } from "./confirm-sign-in-form";

const confirmEmailLink = vi.fn();
vi.mock("@/app/login/email-link-actions", () => ({
  confirmEmailLink: () => confirmEmailLink(),
}));

const BUTTON = "Sign in with this link";
const element = (name: string) => all().filter((el) => el.nodeName === name);
const links = () => element("A").map((a) => [a.textContent, a.getAttribute("href")]);

async function show(props: Partial<React.ComponentProps<typeof ConfirmSignInForm>> = {}) {
  await mount(<ConfirmSignInForm canConfirm signedIn={null} next="/tools" {...props} />);
}

async function press() {
  await fire(element("FORM")[0]!, "submit");
  await tick();
}

/** The result replaced the button, took focus, and says it one time. */
function expectFocusedResult(heading: string) {
  expect(active().nodeName).toBe("H2");
  expect(active().textContent).toBe(heading);
  expect(queryRole("alert")).toBeNull();
  expect(liveTexts()).toEqual([]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  // React reads the submitted form into FormData, and the stand-in DOM is not a real form.
  vi.stubGlobal("FormData", class {});
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ConfirmSignInForm", () => {
  it("names the account in the focused heading, with Continue and Sign out", async () => {
    confirmEmailLink.mockResolvedValue({ kind: "done", email: "new@example.com", next: "/x" });
    await show();
    await press();
    expectFocusedResult("You are signed in as new@example.com");
    expect(description(active())).toContain("If that is not your account");
    expect(links()).toEqual([["Continue", "/x"]]);
    expect(element("FORM")[0]!.getAttribute("action")).toBe("/auth/signout");
    expect(element("FORM")[0]!.getAttribute("method")).toBe("post");
    expect(byRole("button", "Sign out").getAttribute("type")).toBe("submit");
  });

  it("says it can be tried again once, and keeps the button", async () => {
    confirmEmailLink.mockResolvedValue({ kind: "retry", message: EMAIL_LINK_RATE_LIMITED_MESSAGE });
    await show();
    await press();
    expect(liveTexts()).toEqual([EMAIL_LINK_RATE_LIMITED_MESSAGE]);
    expect(queryRole("alert")).toBeNull();
    expect(byRole("button", BUTTON)).toBeTruthy();
  });

  it("keeps the page and says so when the call itself fails, and works on a second press", async () => {
    confirmEmailLink.mockRejectedValueOnce(new Error("offline"));
    confirmEmailLink.mockResolvedValue({ kind: "done", email: null, next: "/tools" });
    await show();
    await press();
    expect(liveTexts()).toEqual([EMAIL_LINK_UNREACHABLE_MESSAGE]);
    await press();
    expectFocusedResult("You are signed in");
  });

  it("offers only the sign-in page when a dead link is pressed signed out", async () => {
    confirmEmailLink.mockResolvedValue({
      kind: "expired",
      message: EMAIL_LINK_EXPIRED_MESSAGE,
      signedIn: null,
    });
    await show();
    await press();
    expectFocusedResult("This link cannot be used");
    expect(description(active())).toBe(EMAIL_LINK_EXPIRED_MESSAGE);
    expect(links()).toEqual([["Go to the sign-in page", "/login?next=%2Ftools"]]);
    expect(queryRole("button", "Sign out")).toBeNull();
  });

  const expectStillSignedIn = (message: string, email = "mine@example.com") => {
    expect(pageText()).toContain(message);
    expect(pageText()).toContain(`You are still signed in as ${email}.`);
    expect(links()).toEqual([
      ["Continue", "/tools"],
      ["Go to the sign-in page", "/login?next=%2Ftools"],
    ]);
    expect(byRole("button", "Sign out")).toBeTruthy();
  };

  it("names the account on a reload after signing in", async () => {
    await show({ canConfirm: false, signedIn: { email: "mine@example.com" } });
    expect(element("H2")[0]!.textContent).toBe("No sign-in link here");
    expectStillSignedIn(EMAIL_LINK_MISSING_MESSAGE);
  });

  it("names the account when a used link is pressed while signed in", async () => {
    confirmEmailLink.mockResolvedValue({
      kind: "expired",
      message: EMAIL_LINK_EXPIRED_MESSAGE,
      signedIn: { email: "mine@example.com" },
    });
    await show({ signedIn: { email: "mine@example.com" } });
    expect(pageText()).toContain("You are already signed in as mine@example.com.");
    await press();
    expectStillSignedIn(EMAIL_LINK_EXPIRED_MESSAGE);
    expect(description(active())).toContain("mine@example.com");
  });

  it("names the account the answer carries, not the one read when the page loaded", async () => {
    confirmEmailLink.mockResolvedValue({
      kind: "missing",
      message: EMAIL_LINK_MISSING_MESSAGE,
      signedIn: { email: "other@example.com" },
    });
    for (const signedIn of [null, { email: "mine@example.com" }]) {
      await show({ signedIn });
      await press();
      expectFocusedResult("No sign-in link here");
      expectStillSignedIn(EMAIL_LINK_MISSING_MESSAGE, "other@example.com");
      expect(pageText()).not.toContain("mine@example.com");
      await unmount();
    }
  });
});
