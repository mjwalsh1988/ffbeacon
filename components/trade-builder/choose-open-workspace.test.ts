import { describe, expect, it, vi } from "vitest";
import { SignalCheckWorkspace } from "@/app/tools/trade-calculator/signal-check-workspace";
import { openWorkspaceFor } from "./choose-open-workspace";
import { OpenTradeWorkspace } from "./open-trade-workspace";

vi.mock("@/app/tools/trade-calculator/signal-check-workspace", () => ({
  SignalCheckWorkspace: () => null,
}));
vi.mock("./open-trade-workspace", () => ({ OpenTradeWorkspace: () => null }));

describe("openWorkspaceFor", () => {
  it("gives the shared workspace when the switch is on", () => {
    expect(openWorkspaceFor(true)).toBe(OpenTradeWorkspace);
  });

  it("gives the old workspace when the switch is off or missing", () => {
    expect(openWorkspaceFor(false)).toBe(SignalCheckWorkspace);
    expect(openWorkspaceFor(undefined)).toBe(SignalCheckWorkspace);
  });
});
