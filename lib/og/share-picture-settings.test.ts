/** A share picture takes its format and source from the address or the site, never the visitor (audit 1040). */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ fail: false }));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<typeof import("@/lib/source")>()),
  getActiveFormats: async () => [{ slug: "redraft-ppr-std" }, { slug: "dynasty-ppr-sf" }],
  getAvailableSourcesStrict: async () => {
    if (state.fail) throw new Error("down");
    return [{ slug: "site-default", is_default: true }];
  },
}));

const { sharePictureSettings } = await import("./share-picture-settings");
const read = (query: string) =>
  sharePictureSettings({} as never, new URL(`https://ffbeacon.test/x${query}`));

describe("sharePictureSettings", () => {
  it("uses the site defaults when the address names nothing", async () => {
    await expect(read("")).resolves.toEqual({
      formatSlug: "redraft-ppr-std",
      sourceSlug: "site-default",
    });
  });

  it("keeps what the address names", async () => {
    await expect(read("?format=dynasty-ppr-sf&source=other")).resolves.toEqual({
      formatSlug: "dynasty-ppr-sf",
      sourceSlug: "other",
    });
  });

  it("uses the defaults for an unknown format or a malformed source", async () => {
    await expect(read("?format=junk&source=NO")).resolves.toEqual({
      formatSlug: "redraft-ppr-std",
      sourceSlug: "site-default",
    });
  });

  it("throws when the default source cannot be read", async () => {
    state.fail = true;
    await expect(read("")).rejects.toThrow();
    state.fail = false;
  });
});
