import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { GuestHomeForm } from "./guest-home-form";

const html = renderToStaticMarkup(<GuestHomeForm />);

describe("GuestHomeForm", () => {
  it("is one plain GET form to League Pulse, with no script", () => {
    expect(html.match(/<form/g)).toHaveLength(1);
    expect(html).toMatch(/<form[^>]*action="\/tools\/league-pulse"/);
    expect(html).toMatch(/<form[^>]*method="get"/);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onsubmit");
  });

  it("has one text field named username with a visible label tied to it", () => {
    expect(html.match(/<input/g)).toHaveLength(1);
    const input = html.match(/<input[^>]*>/)?.[0] ?? "";
    expect(input).toContain('name="username"');
    expect(input).toContain('type="text"');
    expect(input).toContain('id="home-sleeper-username"');
    expect(input).toContain('autoComplete="username"');
    expect(input).toContain('autoCapitalize="none"');
    expect(input).toContain('spellCheck="false"');
    expect(input).toContain('class="ss-field"');
    const label = html.match(/<label[^>]*>[^<]*<\/label>/)?.[0] ?? "";
    expect(label).toContain('for="home-sleeper-username"');
    expect(label).toContain(">Sleeper username<");
    expect(label).not.toContain("sr-only");
  });

  it("has one submit button that says Show my leagues", () => {
    expect(html.match(/<button/g)).toHaveLength(1);
    const button = html.match(/<button[^>]*>[^<]*<\/button>/)?.[0] ?? "";
    expect(button).toContain('type="submit"');
    expect(button).toContain(">Show my leagues<");
    expect(button).toContain("ss-btn");
  });

  it("stacks on a phone and goes side by side when there is room", () => {
    const form = html.match(/<form[^>]*>/)?.[0] ?? "";
    expect(form).toContain("flex-col");
    expect(form).toContain("sm:flex-row");
    expect(html).toMatch(/<button[^>]*class="[^"]*w-full sm:w-auto/);
  });

  it("puts the guest save notice directly under the form, returning to the home page", () => {
    const afterForm = html.slice(html.indexOf("</form>") + "</form>".length);
    expect(afterForm.startsWith("<div")).toBe(true);
    expect(afterForm).toContain("Type it once. Never again.");
    expect(afterForm).toContain('href="/login?next=%2F"');
    expect(afterForm).toContain("Create a free account");
  });

  it("adds no heading, live region or role", () => {
    expect(html).not.toMatch(/<h[1-6]/);
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain("role=");
  });
});
