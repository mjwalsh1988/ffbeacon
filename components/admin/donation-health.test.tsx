import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DonationHealth } from "./donation-health";

describe("DonationHealth", () => {
  it("says a failed count is not available, never zero", () => {
    const html = renderToStaticMarkup(
      <DonationHealth unsentReceipts={null} openDisputes={null} />,
    );
    expect(html.match(/Not available/g)).toHaveLength(2);
    expect(html).not.toContain(">0<");
    expect(html).not.toContain("Run npm run");
  });

  it("shows zero with nothing to do", () => {
    const html = renderToStaticMarkup(<DonationHealth unsentReceipts={0} openDisputes={0} />);
    expect(html.match(/>0</g)).toHaveLength(2);
    expect(html).not.toContain("Stripe Dashboard");
  });
});
