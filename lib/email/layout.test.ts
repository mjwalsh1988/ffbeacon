import { describe, expect, it } from "vitest";

import { buildBrandedEmail, EMAIL_COLORS, EMAIL_SITE_URL } from "./layout";

describe("buildBrandedEmail header logo", () => {
  const { html } = buildBrandedEmail({
    title: "Title",
    preheader: "Preheader",
    innerHtml: "<p>Body</p>",
    textBody: "Body",
  });
  const img = html.match(/<img[^>]*ff-beacon-logo[^>]*>/)?.[0] ?? "";

  it("uses the bare mark with alt text and explicit dimensions", () => {
    expect(img).toContain(`src="${EMAIL_SITE_URL}/img/email/ff-beacon-logo.png"`);
    expect(img).toContain('alt="FF Beacon"');
    expect(img).toContain('width="72"');
    expect(img).toContain('height="69"');
    expect(img).toContain("display:block");
  });

  it("frames the mark in a cell painted the same ground as the page", () => {
    const cell = html.match(/<td[^>]*border:2px solid[^>]*>/)?.[0] ?? "";
    expect(cell).toContain(`bgcolor="${EMAIL_COLORS.ground}"`);
    expect(cell).toContain(`background-color:${EMAIL_COLORS.ground}`);
    expect(cell).toContain(`border:2px solid ${EMAIL_COLORS.violet}`);
  });

  it("paints no white surface anywhere in the shell", () => {
    expect(html).not.toContain(`bgcolor="${EMAIL_COLORS.white}"`);
    expect(html).not.toContain(`background-color:${EMAIL_COLORS.white}`);
  });

  it("no longer references the black circle image", () => {
    expect(html).not.toContain("ff-beacon-logo-email.png");
  });
});
