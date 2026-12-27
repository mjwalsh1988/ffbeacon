import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_LINK_COOKIE, EMAIL_LINK_NEXT_COOKIE } from "@/lib/auth/email-link";
import ConfirmSignInPage, { metadata } from "./page";

const TOKEN = "b".repeat(56);
let jar: Map<string, string>;
const auth = { verifyOtp: vi.fn(), getUser: vi.fn() };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));
// Shaped like a server action, which is what React turns into a form the browser
// can send without script.
vi.mock("@/app/login/email-link-actions", () => {
  const confirmEmailLink = Object.assign(() => {}, {
    $$FORM_ACTION: () => ({ name: "$ACTION_REF", method: "POST", data: null }),
    bind: () => confirmEmailLink,
  });
  return { confirmEmailLink };
});
vi.mock("@/components/app-shell/page-masthead", () => ({
  PageMasthead: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

const render = async () => renderToStaticMarkup(await ConfirmSignInPage());

beforeEach(() => {
  vi.clearAllMocks();
  jar = new Map([
    [EMAIL_LINK_COOKIE, `email.${TOKEN}`],
    [EMAIL_LINK_NEXT_COOKIE, "/tools"],
  ]);
  auth.getUser.mockResolvedValue({ data: { user: null } });
});

describe("/auth/callback/confirm", () => {
  it("shows a button and never spends the token or sends it to the browser", async () => {
    const html = await render();
    expect(html).toContain("<h1>Finish signing in</h1>");
    expect(html).toContain('type="submit"');
    expect(html).toContain("Sign in with this link");
    expect(html).not.toContain(TOKEN);
    expect(html).not.toContain("Stay signed in");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("centers one narrow column holding the heading and then the button", async () => {
    const html = await render();
    expect(html).toContain("pr-[var(--page-pad)]");
    const column = html.indexOf('<div class="mx-auto w-full max-w-md">');
    const heading = html.indexOf("<h1>");
    const submit = html.indexOf('type="submit"');
    expect(column).toBeGreaterThan(-1);
    expect(heading).toBeGreaterThan(column);
    expect(submit).toBeGreaterThan(heading);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("renders a form the browser can post by itself, before or without script", async () => {
    expect(await render()).toMatch(/<form[^>]* method="POST"/);
  });

  it("sets no referrer policy, which would break a press made before the script loads", () => {
    expect(metadata.referrer).toBeUndefined();
  });

  it("names the account already signed in and offers to keep it", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { email: "mine@example.com" } } });
    const html = await render();
    expect(html).toContain("mine@example.com");
    expect(html).toContain('href="/tools"');
    expect(html).toContain("Stay signed in");
  });

  it("says this browser holds no link, not that the link is dead", async () => {
    jar.delete(EMAIL_LINK_COOKIE);
    const html = await render();
    expect(html).toContain("No sign-in link here");
    expect(html).toContain("different browser or app");
    expect(html).not.toContain("expired or was already used");
    expect(html).not.toContain('role="alert"');
    expect(html).toContain('href="/login?next=%2Ftools"');
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain("still signed in");
  });
});
