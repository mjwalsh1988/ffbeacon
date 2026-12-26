import {
  fakeDocument,
  FakeElement,
  FakeEvent,
  FakeInput,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Typing while a new rule or case saves, then pressing again, leaves one row.
 * The screens run against the real actions over an in-memory table.
 */

type Row = Record<string, unknown> & { id: string };
const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  /** Holds the next insert until called. */
  release: null as null | (() => void),
  hold: false,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
vi.mock("@/lib/memo-ttl", () => ({ bustMemo: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from(table: string) {
      const rows = (db.rows[table] ??= []) as Row[];
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { status: "draft" }, error: null }) }),
        }),
        update: (patch: object) => ({
          eq: async (_column: string, id: string) => {
            Object.assign(rows.find((r) => r.id === id)!, patch);
            return { error: null };
          },
        }),
        insert(value: object) {
          const row = { ...value, id: `${table}-${rows.length + 1}` } as Row;
          const done = async () => {
            if (table !== "signal_check_audit_log" && db.hold) {
              db.hold = false;
              await new Promise<void>((resolve) => (db.release = resolve));
            }
            rows.push(row);
            return { data: { id: row.id }, error: null };
          };
          return {
            select: () => ({ single: done }),
            then: (ok: (v: unknown) => unknown) => done().then(ok),
          };
        },
      };
    },
  }),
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
const press = (root: FakeElement, name: string) =>
  send(
    root.querySelectorAll("button").find((b) => b.textContent.trim() === name)!,
    "click",
    { button: 0 },
  );
const submit = (root: FakeElement) => send(root.querySelectorAll("form")[0]!, "submit");
const type = async (root: FakeElement, id: string, value: string) => {
  const input = root.all().find((el) => el.id === id) as FakeInput;
  // The value setter React wraps to notice changes is the prototype's.
  Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(input, value);
  input.focus();
  await send(input, "input");
};
const finishInsert = () =>
  act(async () => {
    db.release!();
    await new Promise((done) => setTimeout(done, 20));
  });

beforeEach(() => {
  vi.stubGlobal("FormData", class {});
  db.rows = {};
  db.hold = true;
  db.release = null;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
  vi.unstubAllGlobals();
});

describe("saving twice while typing", () => {
  it("adds one rule, then updates it", async () => {
    const draft = {
      id: "d",
      version: 1,
      status: "draft",
      isActive: false,
      label: null,
      createdAt: "2026-10-01T00:00:00Z",
      ruleCount: 0,
    };
    const root = await mount(<RulesManager rulesets={[draft]} draft={draft} draftRules={[]} />);
    await press(root, "Add a rule");
    await type(root, "f-label", "Studs");
    await type(root, "f-template", "Why.");
    await submit(root);
    await type(root, "f-label", "Studs 2");
    await finishInsert();
    expect(root.textContent).toContain("Rule added. Your later changes are not saved yet.");

    await submit(root);
    expect(root.textContent).toContain("Rule updated.");
    const rows = db.rows.signal_check_rules as Row[];
    expect(rows.map((r) => r.admin_label)).toEqual(["Studs 2"]);
    expect(root.querySelectorAll("form")).toHaveLength(0);
  });

  it("adds one regression case, then updates it", async () => {
    const root = await mount(<RegressionManager cases={[]} rulesets={[]} />);
    await press(root, "Add a case");
    await type(root, "rc-label", "Swap");
    await type(
      root,
      "rc-json",
      JSON.stringify({
        formatSlug: "dynasty-ppr-sflex",
        sides: {
          a: [{ kind: "pick", season: 2027, round: 1 }],
          b: [{ kind: "pick", season: 2027, round: 2 }],
        },
      }),
    );
    await submit(root);
    await type(root, "rc-label", "Swap 2");
    await finishInsert();
    expect(root.textContent).toContain("Saved. Your later changes are not saved yet.");

    await submit(root);
    const rows = db.rows.signal_check_regression_cases as Row[];
    expect(rows.map((r) => r.label)).toEqual(["Swap 2"]);
    expect(root.querySelectorAll("form")).toHaveLength(0);
  });
});
