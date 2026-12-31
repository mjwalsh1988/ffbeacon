import {
  active,
  all,
  byRole,
  click,
  description,
  fire,
  mount,
  queryRole,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordPasswordSignInAction } from "./actions";
import { LoginForm } from "./login-form";

const auth = {
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
};
const createClient = vi.fn(() => ({ auth }));

vi.mock("@/lib/supabase/client", () => ({ createClient: () => createClient() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
// The real Link wants browser globals the stand-in DOM does not have.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("./actions", () => ({
  recordPasswordSignInAction: vi.fn(async () => {}),
  recordPasswordSignUpAction: vi.fn(async () => {}),
}));
vi.mock("./password-reset-actions", () => ({ requestPasswordResetAction: vi.fn() }));

const LOST = "We could not reach the sign-in service. Check your connection and try again.";

const element = (name: string) => all().filter((el) => el.nodeName === name);
const field = (kind: string) => element("INPUT").find((el) => el.getAttribute("type") === kind)!;
const alertText = () => queryRole("alert")?.textContent;

// Already settled, so use() reads it without suspending.
const params = Object.assign(Promise.resolve({}), { status: "fulfilled", value: {} });

async function submit() {
  await fire(element("FORM")[0]!, "submit");
  await tick();
}

async function fill(mode: "link" | "signin" | "signup") {
  await mount(<LoginForm searchParamsPromise={params} />);
  if (mode === "signup") await click(byRole("button", "Create one"));
  await type(field("email"), "someone@example.com");
  if (mode === "link") return;
  await click(byRole("button", "Use a password instead"));
  await type(field("password"), "Abcdefgh1234!x");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  createClient.mockImplementation(() => ({ auth }));
  // React reads the submitted form into FormData, and the stand-in DOM is not a real form.
  vi.stubGlobal("FormData", class {});
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("LoginForm", () => {
  it.each(["link", "signin", "signup"] as const)(
    "keeps the form and says the connection is gone when the %s call cannot be made",
    async (mode) => {
      createClient.mockImplementation(() => {
        throw new Error("Loading chunk failed");
      });
      await fill(mode);
      await submit();
      expect(alertText()).toBe(LOST);
      expect(field("email")).toBeTruthy();
    },
  );

  it.each([
    ["email_change_pending", "One more link to click"],
    ["email_change_done", "Your email address is changed"],
  ])("shows %s as a polite notice, not a failure", async (error, words) => {
    const value = { error };
    const notice = Object.assign(Promise.resolve(value), { status: "fulfilled", value });
    await mount(<LoginForm searchParamsPromise={notice} />);
    const region = () => all().find((el) => el.getAttribute("aria-live") === "polite")!;
    // Empty at first, so the text arrives in a region already being listened to.
    expect(region().textContent).toBe("");
    await vi.advanceTimersByTimeAsync(500);
    await tick();
    expect(region().textContent).toContain(words);
    expect(queryRole("alert")).toBeNull();
    expect(element("P").find((el) => el.textContent.includes(words))!.getAttribute("class")).not.toContain("flare");
  });

  it("shows a failed email change link as a failure", async () => {
    const value = { error: "email_change_failed" };
    const failed = Object.assign(Promise.resolve(value), { status: "fulfilled", value });
    await mount(<LoginForm searchParamsPromise={failed} />);
    expect(alertText()).toBe(
      "That email change link has expired or was already used. Sign in to see your current email address.",
    );
  });

  it("says the same for a provider button", async () => {
    auth.signInWithOAuth.mockRejectedValue(new Error("offline"));
    await mount(<LoginForm searchParamsPromise={params} />);
    await click(byRole("button", "Continue with Google"));
    await tick();
    expect(alertText()).toBe(LOST);
  });

  it("marks and focuses the address the service refused, until it is edited", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: { code: "email_address_invalid" } });
    await fill("link");
    await submit();
    expect(alertText()).toBe("Enter a valid email address.");
    expect(field("email").getAttribute("aria-invalid")).toBe("true");
    expect(description(field("email"))).toBe("Enter a valid email address.");
    expect(active()).toBe(field("email"));
    await type(field("email"), "someone@example.org");
    expect(field("email").getAttribute("aria-invalid")).toBeNull();
    expect(queryRole("alert")).toBeNull();
  });

  it("answers a taken address exactly like a new one", async () => {
    const shown: string[] = [];
    for (const answer of [
      { data: { user: { id: "u" }, session: null }, error: null },
      { data: { user: null, session: null }, error: { code: "user_already_exists" } },
    ]) {
      auth.signUp.mockResolvedValue(answer);
      await fill("signup");
      await submit();
      expect(queryRole("alert")).toBeNull();
      shown.push(
        all().find((el) => el.getAttribute("aria-live") === "polite" && el.textContent.includes("Almost"))!
          .textContent,
      );
      await unmount();
    }
    expect(shown[0]).toContain("If you already have an account, sign in or reset your password.");
    expect(shown[1]).toBe(shown[0]);
  });

  it("leaves after a password sign-in once it is recorded, or after half a second", async () => {
    const assign = vi.fn();
    Object.assign(window.location, { assign });
    auth.signInWithPassword.mockResolvedValue({ error: null });
    vi.mocked(recordPasswordSignInAction).mockReturnValue(new Promise<void>(() => {}));
    await fill("signin");
    await submit();
    expect(assign).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(assign).toHaveBeenCalledWith("/my-beacon");
  });

  it("does not wait out the limit when the record fails", async () => {
    const assign = vi.fn();
    Object.assign(window.location, { assign });
    auth.signInWithPassword.mockResolvedValue({ error: null });
    vi.mocked(recordPasswordSignInAction).mockRejectedValue(new Error("down"));
    await fill("signin");
    await submit();
    expect(assign).toHaveBeenCalledWith("/my-beacon");
  });
});
