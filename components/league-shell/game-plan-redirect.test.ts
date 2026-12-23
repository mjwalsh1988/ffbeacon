import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("the old Team Blueprint address", () => {
  it("redirects for good to Game Plan, nested paths included", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(
      expect.arrayContaining([
        {
          source: "/leagues/:league_id/blueprint",
          destination: "/leagues/:league_id/game-plan",
          permanent: true,
        },
        {
          source: "/leagues/:league_id/blueprint/:path*",
          destination: "/leagues/:league_id/game-plan/:path*",
          permanent: true,
        },
      ]),
    );
  });
});
