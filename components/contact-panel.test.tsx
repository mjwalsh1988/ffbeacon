import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContactPanel } from "./contact-panel";

describe("ContactPanel", () => {
  it("opens the privacy policy in a new tab, so a typed message is kept", () => {
    const html = renderToStaticMarkup(<ContactPanel pageKey="about" />);
    const link = html.match(/<a [^>]*href="\/privacy"[^>]*>([^<]*)<\/a>/);
    expect(link?.[0]).toContain('target="_blank"');
    expect(link?.[0]).toContain('rel="noopener noreferrer"');
    expect(link?.[1]).toBe("Privacy Policy (opens in a new tab)");
  });
});
