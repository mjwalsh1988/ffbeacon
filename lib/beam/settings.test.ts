import { describe, expect, it, vi } from "vitest";
import {
  loadBeamSettings,
  loadBeamSettingsFresh,
  validateBeamSettings,
} from "./settings";

type Reply = { data: unknown; error: unknown };

/** A beam_settings read that answers with each reply in turn. */
function clientReturning(...replies: Reply[]) {
  const maybeSingle = vi.fn(async () => replies.shift() ?? { data: null, error: null });
  const client = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  } as never;
  return { client, maybeSingle };
}

const ON: Reply = { data: { settings: { feature: { enabled: true } } }, error: null };
const FAILED: Reply = { data: null, error: { message: "boom" } };

describe("BEAM feature switch", () => {
  it("parses an empty object to off", () => {
    const result = validateBeamSettings({});
    expect(result.ok && result.settings.feature.enabled).toBe(false);
  });

  it.each([true, false])("round trips %s", (enabled) => {
    const result = validateBeamSettings({ feature: { enabled } });
    expect(result.ok && result.settings.feature.enabled).toBe(enabled);
  });

  it("rejects a non-boolean", () => {
    expect(validateBeamSettings({ feature: { enabled: "yes" } }).ok).toBe(false);
  });

  it("reads a failed read as off and does not cache it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client, maybeSingle } = clientReturning(FAILED, ON);

    expect((await loadBeamSettings(client)).feature.enabled).toBe(false);
    expect((await loadBeamSettings(client)).feature.enabled).toBe(true);
    expect(maybeSingle).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it("tells a failed admin read from a missing row", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = clientReturning(FAILED, { data: null, error: null });

    expect(await loadBeamSettingsFresh(client)).toEqual({ ok: false });
    expect(await loadBeamSettingsFresh(client)).toMatchObject({ ok: true, rowFound: false });
    vi.restoreAllMocks();
  });
});
