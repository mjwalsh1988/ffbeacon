import { describe, expect, it } from "vitest";
import { resolveFormat, supportedFormatCandidates } from "./format";
import type { SignalCheckSettings } from "./types";

const FORMAT = {
  id: "f1",
  slug: "dyn",
  display_name: "Dynasty",
  league_type: "dynasty",
  scoring_type: "ppr",
  is_superflex: false,
  te_premium_bonus: 0,
  display_order: 1,
  is_active: true,
};
const SETTINGS = { disabledFormatSlugs: [] } as unknown as SignalCheckSettings;

/** Both tables answer, except the one named, which fails. */
function client(failing?: "format_configs" | "source_registry") {
  return {
    from(table: string) {
      const one =
        table === "source_registry" ? { supported_format_slugs: ["dyn"] } : FORMAT;
      const answer = (data: unknown) =>
        table === failing ? { data: null, error: { message: "down" } } : { data, error: null };
      const query = {
        select: () => query,
        eq: () => query,
        order: async () => answer([FORMAT]),
        maybeSingle: async () => answer(one),
      };
      return query;
    },
  } as unknown as Parameters<typeof resolveFormat>[0];
}

const strict = { throwOnReadError: true };

describe("Signal Check format reads", () => {
  it.each(["format_configs", "source_registry"] as const)(
    "throws on a failed %s read when asked to",
    async (table) => {
      await expect(resolveFormat(client(table), "dyn", strict)).rejects.toThrow("down");
      await expect(supportedFormatCandidates(client(table), SETTINGS, strict)).rejects.toThrow("down");
    },
  );

  it("answers as before when the reads succeed", async () => {
    await expect(resolveFormat(client(), "dyn", strict)).resolves.toMatchObject({ slug: "dyn" });
    await expect(supportedFormatCandidates(client(), SETTINGS, strict)).resolves.toHaveLength(1);
  });

  it("leaves the callers that did not ask as they were", async () => {
    await expect(resolveFormat(client("format_configs"), "dyn")).resolves.toBeNull();
    await expect(supportedFormatCandidates(client("format_configs"), SETTINGS)).resolves.toEqual([]);
  });
});
