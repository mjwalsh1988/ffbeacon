import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("lucide-react", () => ({
  RotateCw: ({ className }: { className?: string }) => (
    <svg data-icon="rotate-cw" aria-hidden="true" className={className} />
  ),
}));

import { SleeperUnavailable } from "./sleeper-unavailable";

describe("SleeperUnavailable", () => {
  it("renders, for the Free Agent Finder, the markup that page had before the move", () => {
    const html = renderToStaticMarkup(
      <SleeperUnavailable
        href="/tools/free-agent-finder"
        headingId="faf-unavailable-heading"
      />,
    );
    expect(html).toBe(
      '<section aria-labelledby="faf-unavailable-heading">' +
        '<h2 id="faf-unavailable-heading" class="ss-display text-[28px] text-flare-ink sm:text-[32px]">' +
        "Sleeper did not send your league list just now.</h2>" +
        '<p class="mt-4 text-[17px] leading-relaxed text-ink-muted">' +
        "That usually clears within a minute. Nothing about your leagues has changed.</p>" +
        '<a href="/tools/free-agent-finder" class="ss-btn mt-6">' +
        '<svg data-icon="rotate-cw" aria-hidden="true" class="h-4 w-4"></svg>' +
        "Try again</a></section>",
    );
  });

  it("takes the page to load again and the heading id from its caller", () => {
    const html = renderToStaticMarkup(
      <SleeperUnavailable href="/" headingId="cockpit-unavailable-heading" />,
    );
    expect(html).toContain('<a href="/" class="ss-btn mt-6">');
    expect(html).toContain('aria-labelledby="cockpit-unavailable-heading"');
    expect(html).toContain('<h2 id="cockpit-unavailable-heading"');
    expect(html.match(/<h2/g)).toHaveLength(1);
  });
});
