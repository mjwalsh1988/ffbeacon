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

  it("frames the mark in a cell that paints its own background", () => {
    expect(html).toContain(`bgcolor="${EMAIL_COLORS.white}"`);
    expect(html).toContain(`border:2px solid ${EMAIL_COLORS.violet}`);
  });

  it("no longer references the black circle image", () => {
    expect(html).not.toContain("ff-beacon-logo-email.png");
  });
});
