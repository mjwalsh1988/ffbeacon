import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * A static import of the launcher in the header would put BEAM's client code in
 * the layout chunk even with the feature off. See ./lazy.tsx.
 */
describe("the header loads Ask BEAM lazily", () => {
  const header = readFileSync(
    fileURLToPath(new URL("../site-header-controls.tsx", import.meta.url)),
    "utf8",
  );

  it("does not import the launcher directly", () => {
    expect(header).not.toContain("beam-launcher");
    expect(header).toContain('from "@/components/beam/lazy"');
  });
});
