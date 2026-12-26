import {
  fakeDocument,
  FakeElement,
  FakeEvent,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOST_CHECK, LOST_CREATE, LOST_SAVE } from "@/lib/lost-connection";

/** Signal Check admin with no connection: the page and what was typed stay. */

const actions = vi.hoisted(() => ({
  createDraftRuleset: vi.fn(),
  saveRule: vi.fn(),
  deleteRule: vi.fn(),
  publishRuleset: vi.fn(),
  rollbackRuleset: vi.fn(),
  upsertRegressionCase: vi.fn(),
  deleteRegressionCase: vi.fn(),
  runRegression: vi.fn(),
}));
vi.mock("./actions", () => actions);
vi.mock("./regression-actions", () => actions);
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: ({ onConfirm }: { onConfirm: () => void }) => (
    <button type="button" onClick={onConfirm}>
      Confirm
    </button>
  ),
}));

const { RulesManager } = await import("./rules/rules-manager");
const { RegressionManager } = await import("./regression/regression-manager");

// React reads a select's options, which the stand-in DOM does not have.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});

let unmount: (() => Promise<void>) | null = null;
async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}
const send = (target: FakeElement, type: string, init: Record<string, unknown> = {}) =>
  act(async () => {
    target.dispatchEvent(new FakeEvent(type, init));
    await new Promise((done) => setTimeout(done, 20));
  });
const press = (root: FakeElement, name: string) => {
  const found = root
    .querySelectorAll("button")
    .find((b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
  if (!found) throw new Error(`no button ${name}`);
  return send(found, "click", { button: 0 });
};
const submit = (root: FakeElement) => send(root.querySelectorAll("form")[0]!, "submit");

const DRAFT = {
  id: "d",
  version: 2,
  status: "draft",
  isActive: false,
  label: null,
  createdAt: "2026-10-01T00:00:00Z",
  ruleCount: 1,
};
const RULE = {
  id: "r",
  sortOrder: 0,
  scope: "single_asset",
  phase: "post_format_calibration",
  condition: {},
  action: { type: "multiply_pct", value: 1 },
  stackable: false,
  stackGroup: null,
  maxAdjustment: null,
  adminLabel: "Studs",
  internalDescription: null,
  publicExplanationTemplate: "",
  enabled: true,
};
const CASE = {
  id: "c",
  label: "Studs",
  formatSlug: "f",
  inputJson: "{}",
  expectedVerdict: "",
  expectedMarginMin: "",
  expectedMarginMax: "",
  expectedTradeShape: "",
  expectedConfidence: "",
  adminNotes: "",
};
const rules = () => <RulesManager rulesets={[DRAFT]} draft={DRAFT} draftRules={[RULE]} />;
const cases = () => <RegressionManager cases={[CASE]} rulesets={[]} />;

beforeEach(() => {
  // React builds one from the submitted form, which here is a stand-in.
  vi.stubGlobal("FormData", class {});
  for (const action of Object.values(actions)) {
    action.mockReset();
    action.mockRejectedValue(new TypeError("Failed to fetch"));
  }
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Signal Check rules", () => {
  it("keeps the rule form open until the rule is saved", async () => {
    const root = await mount(rules());
    await press(root, "Edit rule Studs");
    await submit(root);
    expect(root.textContent).toContain(`Failed: ${LOST_SAVE.error}`);
    expect(root.querySelectorAll("form")).toHaveLength(1);

    actions.saveRule.mockResolvedValue({ ok: false, error: "Bad value." });
    await submit(root);
    expect(root.textContent).toContain("Failed: Bad value.");
    expect(root.querySelectorAll("form")).toHaveLength(1);

    actions.saveRule.mockResolvedValue({ ok: true });
    await submit(root);
    expect(root.textContent).toContain("Rule updated.");
    expect(root.querySelectorAll("form")).toHaveLength(0);
  });

  it("does not close a form opened while another was saving", async () => {
    let finish!: (value: { ok: boolean }) => void;
    actions.saveRule.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const root = await mount(rules());
    await press(root, "Edit rule Studs");
    await submit(root);
    await press(root, "Cancel");
    await press(root, "Add a rule");
    await act(async () => finish({ ok: true }));
    expect(root.textContent).toContain("Rule updated.");
    expect(root.querySelectorAll("form")).toHaveLength(1);
  });

  it("asks for a check before a second draft, publish or delete", async () => {
    const root = await mount(rules());
    await press(root, "Create draft");
    expect(root.textContent).toContain(LOST_CREATE.error);
    await press(root, "Publish");
    expect(root.textContent).toContain(LOST_CHECK.error);
    await press(root, "Delete rule Studs");
    await press(root, "Confirm");
    expect(actions.deleteRule).toHaveBeenCalledWith("r");
    expect(root.textContent).toContain(LOST_CHECK.error);
  });
});

describe("Signal Check regression cases", () => {
  it("keeps the case form, and tells an edit from a new case", async () => {
    const root = await mount(cases());
    await press(root, "Edit case Studs");
    await submit(root);
    expect(root.textContent).toContain(LOST_SAVE.error);
    expect(root.querySelectorAll("form")).toHaveLength(1);
    await press(root, "Cancel");
    await press(root, "Add a case");
    await submit(root);
    expect(root.textContent).toContain(LOST_CREATE.error);
    expect(root.querySelectorAll("form")).toHaveLength(1);
  });

  it("does not close a form opened while another was saving", async () => {
    let finish!: (value: { ok: boolean }) => void;
    actions.upsertRegressionCase.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const root = await mount(cases());
    await press(root, "Edit case Studs");
    await submit(root);
    await press(root, "Cancel");
    await press(root, "Add a case");
    await act(async () => finish({ ok: true }));
    expect(root.textContent).toContain("Saved.");
    expect(root.querySelectorAll("form")).toHaveLength(1);
  });

  it("survives a lost run and a lost delete", async () => {
    const root = await mount(cases());
    await press(root, "Run 1 case(s)");
    expect(root.textContent).toContain(
      "Failed: The answer did not arrive. Check your connection and run it again.",
    );
    await press(root, "Delete case Studs");
    await press(root, "Confirm");
    expect(root.textContent).toContain(LOST_CHECK.error);
  });
});
