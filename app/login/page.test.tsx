import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("./actions", () => ({
  recordPasswordSignInAction: vi.fn(),
  recordPasswordSignUpAction: vi.fn(),
}));
vi.mock("./password-reset-actions", () => ({ requestPasswordResetAction: vi.fn() }));

// Already settled, so use() reads it without suspending.
const params = Object.assign(Promise.resolve({}), { status: "fulfilled", value: {} });

describe("/login layout", () => {
  it("centers one narrow column holding the heading, the label and the submit button", () => {
    const html = renderToStaticMarkup(<LoginPage searchParams={params} />);
    expect(html).toContain("pr-[var(--page-pad)]");
    const column = html.indexOf('<div class="mx-auto w-full max-w-md">');
    const heading = html.indexOf("<h1");
    const label = html.indexOf("Email address</label>");
    const submit = html.indexOf('type="submit"');
    expect(column).toBeGreaterThan(-1);
    expect(heading).toBeGreaterThan(column);
    expect(label).toBeGreaterThan(heading);
    expect(submit).toBeGreaterThan(label);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
