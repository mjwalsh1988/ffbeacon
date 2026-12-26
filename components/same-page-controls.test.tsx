/**
 * Controls that act on the page they are already on: the retry button, focus
 * after a page load, the lens filter, the header menus and the board claim.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const assign = vi.fn();
const reload = vi.fn();
const replaceState = vi.fn();
const saveSource = vi.fn(async (_slug: string) => {});
const saveFormat = vi.fn(async (_slug: string) => {});
let pathname = "/x";
let search = "";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/app/actions/preferences", () => ({
  saveSourcePreference: (slug: string) => saveSource(slug),
  saveFormatPreference: (slug: string) => saveFormat(slug),
}));
vi.mock("@/app/tools/custom-rankings/actions", () => ({
  claimGuestBoardAction: async () => ({ ok: true, boardId: "b1" }),
}));
vi.mock("@/app/tools/custom-rankings/wizard", () => ({ Wizard: () => null }));
vi.mock("@/app/tools/custom-rankings/runner", () => ({ Runner: () => null }));

import {
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { RankerApp } from "@/app/tools/custom-rankings/ranker-app";
import { FormatToggle } from "@/components/format-toggle";
import { FragmentFocus, GIVE_UP_AFTER_MS, MAX_ATTEMPTS } from "@/components/fragment-focus";
import { LensSwitch } from "@/components/manager-shell/lens-switch";
import { SourceToggle } from "@/components/source-toggle";
import { EvaluationState } from "@/components/trade-ideas/evaluation-states";

const store = new Map<string, string>();

function stubWindow(path = "/x", query = "", hash = "") {
  pathname = path;
  search = query;
  vi.stubGlobal("window", {
    localStorage: { setItem: vi.fn() },
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    location: {
      href: `https://example.test${path}${query ? `?${query}` : ""}${hash}`,
      pathname: path,
      search: query ? `?${query}` : "",
      hash,
      assign,
      replace,
      reload,
    },
    history: { state: null, replaceState },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

beforeEach(() => {
  store.clear();
  stubWindow();
  vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = (n: TestNode) => n.tag === "button";
const trigger = (n: TestNode) => n.props["aria-haspopup"] === "menu";
const item = (n: TestNode) => n.props.role === "menuitemradio";
const rerender: TestNode = { tag: "button", children: [], props: { onClick: () => {} } };

describe("Try again on a trade evaluation", () => {
  it("reloads the address it is already on, says so, and ignores a second press", () => {
    stubWindow("/leagues/1/trade-ideas", "in=a");
    const view = renderInteractive(
      <EvaluationState kind="error" retryHref="/leagues/1/trade-ideas?in=a#trade-evaluation" />,
    );
    view.click(view.one(button, "retry"));
    view.click(view.one(button, "retry"));

    expect(reload).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/leagues/1/trade-ideas?in=a#trade-evaluation",
    );
    expect(view.one(button, "retry").props["aria-disabled"]).toBe(true);
    expect(textOf(view.root)).toContain("Loading the evaluation again");
  });

  it("tells a rate limited reader to press it, and promises no rerun", () => {
    const view = renderInteractive(
      <EvaluationState kind="rate-limited" retryHref="/leagues/1/trade-ideas?in=a#trade-evaluation" />,
    );
    expect(textOf(view.root)).toContain("Wait a minute, then press Try again.");
    expect(textOf(view.root)).not.toContain("run again shortly");
  });
});

describe("FragmentFocus", () => {
  function page() {
    const body = {};
    const doc = {
      body,
      activeElement: body as unknown,
      getElementById: vi.fn(),
      querySelector: vi.fn(),
    };
    let changed = () => {};
    vi.stubGlobal("document", doc);
    vi.stubGlobal(
      "MutationObserver",
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe() {}
        disconnect() {
          changed = () => {};
        }
      },
    );
    const element = (rects: number) => {
      const el = {
        id: "trade-evaluation",
        isConnected: true,
        rects,
        getClientRects: () => ({ length: el.rects }),
        closest: () => null,
        focus: vi.fn(() => {
          if (el.rects > 0) doc.activeElement = el;
        }),
      };
      return el;
    };
    return { doc, element, mutate: () => changed() };
  }

  it("waits for a hidden target to be revealed before dropping the fragment", () => {
    vi.useFakeTimers();
    stubWindow("/x", "", "#trade-evaluation");
    const { doc, element, mutate } = page();
    const target = element(0);
    doc.getElementById.mockReturnValue(target);
    renderInteractive(<FragmentFocus />);
    expect(replaceState).not.toHaveBeenCalled();

    target.rects = 1;
    mutate();
    expect(doc.activeElement).toBe(target);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/x");
  });

  it("focuses the real control when a loading fallback is replaced", () => {
    vi.useFakeTimers();
    stubWindow("/x", "", "#trade-evaluation");
    const { doc, element, mutate } = page();
    const fallback = element(1);
    const real = element(1);
    doc.getElementById.mockReturnValue(fallback);
    renderInteractive(<FragmentFocus />);
    expect(doc.activeElement).toBe(fallback);

    fallback.isConnected = false;
    doc.activeElement = doc.body;
    doc.getElementById.mockReturnValue(real);
    mutate();
    expect(doc.activeElement).toBe(real);
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it("gives up after a bounded wait", () => {
    vi.useFakeTimers();
    stubWindow("/x", "", "#trade-evaluation");
    const { doc, element } = page();
    doc.getElementById.mockReturnValue(element(0));
    renderInteractive(<FragmentFocus />);
    vi.advanceTimersByTime(GIVE_UP_AFTER_MS);
    expect(replaceState).toHaveBeenCalledTimes(1);
  });
});

describe("LensSwitch", () => {
  it("writes lens=all, so a Dynasty default does not come back", () => {
    stubWindow("/tools/manager-pulse/fan", "");
    const view = renderInteractive(
      <LensSwitch lens="dynasty" counts={{ leagueSeasons: 3, dynasty: 2, redraft: 1 }} />,
    );
    view.click(view.all(button)[0]);
    expect(assign).toHaveBeenCalledWith("/tools/manager-pulse/fan?lens=all#lens-option-all");
  });
});

const formats = ["one", "two"].map((slug) => ({
  id: slug,
  slug,
  display_name: `Format ${slug}`,
  is_default: false,
}));
const sources = ["alpha", "beta"].map((slug) => ({
  slug,
  display_name: `Source ${slug}`,
  description: null,
  supported_format_slugs: null,
}));

describe("header menus", () => {
  it.each([
    [
      "source",
      "source=beta",
      <SourceToggle key="s" options={sources} initialSlug="alpha" currentFormatSlug="one" allFormats={[]} />,
      saveSource,
      "beta",
      "Saved Source beta as your source.",
    ],
    [
      "format",
      "format=two",
      <FormatToggle key="f" options={formats} initialSlug="one" />,
      saveFormat,
      "two",
      "Saved Format two as your format.",
    ],
  ])(
    "saves a %s a shared link already shows, without loading",
    async (_name, query, element, save, slug, sentence) => {
      stubWindow("/rankings", query);
      const view = renderInteractive(element);
      view.click(view.one(trigger, "trigger"));
      view.click(view.all(item)[1]);
      await vi.waitFor(() => expect(save).toHaveBeenCalledWith(slug));
      await Promise.resolve();
      view.click(rerender);
      expect(textOf(view.root)).toContain(sentence);
      expect(assign).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    },
  );

  // A hover fill on the chosen row would put ground text on wash.
  it.each([
    [
      "source",
      <SourceToggle key="s" options={sources} initialSlug="alpha" currentFormatSlug="one" allFormats={[]} />,
    ],
    ["format", <FormatToggle key="f" options={formats} initialSlug="one" />],
  ])("keeps the chosen %s row's ink fill under the pointer", (_name, element) => {
    const view = renderInteractive(element);
    view.click(view.one(trigger, "trigger"));
    const [chosen, other] = view.all(item).map((n) => String(n.props.className));
    expect(chosen).toContain("bg-ink text-ground");
    expect(chosen).not.toContain("hover:bg-wash");
    expect(other).toContain("hover:bg-wash");
  });

  it("sets no text color on the warnings inside the chosen source row", () => {
    const options = sources.map((s) => ({ ...s, supported_format_slugs: ["two"] }));
    const view = renderInteractive(
      <SourceToggle options={options} initialSlug="alpha" currentFormatSlug="one" allFormats={[]} />,
    );
    view.click(view.one(trigger, "trigger"));
    const notes = view.all((n) => n.tag === "span" && textOf(n).trim() === "(changes format)");
    const tips = view.all((n) => n.props.role === "tooltip");
    // The first of each is in the chosen row.
    expect(String(notes[0].props.className)).not.toContain("text-accent");
    expect(String(tips[0].props.className)).not.toContain("text-ink-muted");
    expect(String(notes[1].props.className)).toContain("text-accent");
    expect(String(tips[1].props.className)).toContain("text-ink-muted");
  });

  it("saves a format inside a league without loading, with the note on the button", async () => {
    stubWindow("/leagues/1", "");
    const view = renderInteractive(<FormatToggle options={formats} initialSlug="one" />);
    const note = view.one((n) => n.tag === "p", "note");
    expect(view.one(trigger, "trigger").props["aria-describedby"]).toBe(note.props.id);

    view.click(view.one(trigger, "trigger"));
    view.click(view.all(item)[1]);
    await vi.waitFor(() => expect(saveFormat).toHaveBeenCalledWith("two"));
    await Promise.resolve();
    view.click(rerender);

    expect(textOf(view.root)).toContain("Saved. This league keeps its own format.");
    expect(textOf(view.one(trigger, "trigger"))).toContain("Format two");
    expect(assign).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("claiming a guest board", () => {
  const app = (claim: boolean, board: string | null = null) => (
    <RankerApp
      initialPayload={null}
      signedIn
      formats={[]}
      sources={[]}
      defaultSourceSlug={null}
      defaultFormatSlug="one"
      limits={{} as never}
      boards={[]}
      presetBoardId={board}
      hasGuestBoard={false}
      claim={claim}
      publishedFormatSlugs={[]}
    />
  );
  const status = (n: TestNode) => n.props.role === "status";

  it("loads the claimed board as a new page and says it was saved once", async () => {
    stubWindow("/tools/custom-rankings", "claim=1");
    renderInteractive(app(true));
    await vi.waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/tools/custom-rankings?board=b1"),
    );

    const next = renderInteractive(app(false, "b1"));
    expect(textOf(next.one(status, "status"))).toBe("Your guest board is now saved to your account.");
    expect(store.size).toBe(0);
  });

  it.each([
    ["another board", "b2", 0],
    ["a minute later", "b1", 60_000],
  ])("drops a held message on %s", (_name, board, age) => {
    stubWindow("/tools/custom-rankings");
    store.set(
      "ffbeacon.ranker.claimed",
      JSON.stringify({ boardId: "b1", at: Date.now() - age, message: "Saved." }),
    );
    const view = renderInteractive(app(false, board));
    expect(textOf(view.one(status, "status"))).toBe("");
    expect(store.size).toBe(0);
  });
});

describe("FragmentFocus and a disclosure", () => {
  // A MutationObserver that records each observe and callback, and calls back
  // for an attribute write it is watching, as the browser would.
  function watch(detailsShown: boolean) {
    const log = { observes: [] as MutationObserverInit[], callbacks: 0 };
    let deliver: (() => void) | null = null;
    let pending = 0;
    let watching: MutationObserverInit | null = null;
    const write = (name: string) => {
      if (watching?.attributes && (watching.attributeFilter?.includes(name) ?? true)) pending++;
    };
    vi.stubGlobal(
      "MutationObserver",
      class {
        constructor(callback: () => void) {
          deliver = callback;
        }
        observe(_node: unknown, options: MutationObserverInit) {
          watching = options;
          log.observes.push(options);
        }
        disconnect() {
          watching = null;
        }
      },
    );
    const details = {
      opened: 0,
      open: false,
      rects: detailsShown ? 1 : 0,
      isConnected: true,
      getClientRects: () => ({ length: details.rects }),
      hasAttribute: () => details.open,
      setAttribute: vi.fn((name: string) => {
        details.open = true;
        details.opened++;
        write(name);
      }),
    };
    const target = {
      id: "trade-evaluation",
      isConnected: true,
      getClientRects: () => ({ length: 0 }),
      closest: () => details,
      focus: vi.fn(),
    };
    const body = {};
    vi.stubGlobal("document", {
      body,
      activeElement: body,
      getElementById: () => target,
      querySelector: () => null,
    });
    // One outside change, then whatever that change sets off.
    const mutate = () => {
      pending++;
      for (let i = 0; i < 1000 && pending > 0 && watching; i++) {
        pending--;
        log.callbacks++;
        deliver?.();
      }
    };
    return { log, details, mutate };
  }

  it.each([
    ["closed", false, 1],
    ["already open", true, 0],
  ])("stays bounded for a hidden target in a %s disclosure", (_name, open, writes) => {
    vi.useFakeTimers();
    stubWindow("/x", "", "#trade-evaluation");
    const { log, details, mutate } = watch(true);
    details.open = open;
    renderInteractive(<FragmentFocus />);

    mutate();
    // Nothing it did itself called it back.
    expect(log.callbacks).toBe(1);
    expect(details.opened).toBe(writes);

    for (let i = 0; i < MAX_ATTEMPTS + 50; i++) mutate();
    expect(log.callbacks).toBeLessThanOrEqual(MAX_ATTEMPTS);
    expect(details.opened).toBe(writes);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(log.observes.every((o) => !o.attributeFilter?.includes("open"))).toBe(true);
  });

  it("leaves a disclosure that is not on the page alone until it is", () => {
    vi.useFakeTimers();
    stubWindow("/x", "", "#trade-evaluation");
    const { details, mutate } = watch(false);
    renderInteractive(<FragmentFocus />);
    mutate();
    expect(details.opened).toBe(0);

    details.rects = 1;
    mutate();
    mutate();
    expect(details.opened).toBe(1);
  });
});
