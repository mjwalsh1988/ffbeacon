import https from "node:https";
import { createRequire } from "node:module";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Runs the font loader of the installed Next against the saved fonts in
 * assets/site-fonts, with the network closed. The arguments match app/layout.tsx.
 */

const require = createRequire(import.meta.url);
const LOADER = "next/dist/compiled/@next/font/dist/google/loader.js";

type Loader = (options: {
  functionName: string;
  data: Record<string, unknown>[];
  emitFontFile: (content: Buffer, ext: string, preload: boolean) => string;
  isDev: boolean;
  isServer: boolean;
}) => Promise<{ css: string }>;

const FONTS = [
  { functionName: "Big_Shoulders", weight: ["900"], files: 3 },
  { functionName: "Schibsted_Grotesk", weight: ["400", "500", "700"], files: 2 },
  { functionName: "Martian_Mono", weight: ["400", "600"], files: 4 },
];

describe("site fonts", () => {
  const network = vi.spyOn(https, "get").mockImplementation(() => {
    throw new Error("the build asked the network for a font");
  });

  beforeAll(() => {
    vi.stubEnv(
      "NEXT_FONT_GOOGLE_MOCKED_RESPONSES",
      path.join(process.cwd(), "assets/site-fonts/responses.cjs"),
    );
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    network.mockRestore();
  });

  it.each(FONTS)("$functionName loads from the project", async ({ functionName, weight, files }) => {
    const loader = (require(LOADER) as { default: Loader }).default;
    const emitted: { ext: string; signature: string; preload: boolean }[] = [];
    const { css } = await loader({
      functionName,
      data: [{ subsets: ["latin"], weight, variable: "--font-x", display: "swap" }],
      emitFontFile: (content, ext, preload) => {
        emitted.push({ ext, signature: content.subarray(0, 4).toString("latin1"), preload });
        return `/media/${emitted.length}.${ext}`;
      },
      isDev: false,
      isServer: true,
    });

    expect(emitted).toHaveLength(files);
    expect(emitted.every((f) => f.ext === "woff2" && f.signature === "wOF2")).toBe(true);
    expect(emitted.filter((f) => f.preload)).toHaveLength(1);
    expect(css).not.toMatch(/gstatic|FONT_DIR|site-fonts/);
    expect(network).not.toHaveBeenCalled();
  });
});
