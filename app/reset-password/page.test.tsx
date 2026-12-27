import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ResetPasswordPage from "./page";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => ({ name, value: "waiting" }) }),
}));
vi.mock("./actions", () => ({ resetPassword: vi.fn() }));

describe("/reset-password layout", () => {
  it("centers one narrow column holding the heading, the label and the submit button", async () => {
    const html = renderToStaticMarkup(await ResetPasswordPage());
    expect(html).toContain("pr-[var(--page-pad)]");
    const column = html.indexOf('<div class="mx-auto w-full max-w-md">');
    const heading = html.indexOf("<h1");
    const label = html.indexOf("New password</label>");
    const submit = html.indexOf('type="submit"');
    expect(column).toBeGreaterThan(-1);
    expect(heading).toBeGreaterThan(column);
    expect(label).toBeGreaterThan(heading);
    expect(submit).toBeGreaterThan(label);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
