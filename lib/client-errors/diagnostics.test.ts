import { describe, expect, it } from "vitest";
import {
  buildClientReport,
  classifyNoise,
  createReporter,
  describeElement,
  DESCRIPTOR_PATTERN,
  firstDifference,
  isHydrationMessage,
  isTranslated,
  rebuiltFrom,
  type ElementLike,
  isOutsideScript,
  REPORT_CAPS,
  scrubText,
  type PageSnapshot,
} from "./diagnostics";

const page: PageSnapshot = {
  pathname: "/my-beacon/orders/abc",
  origin: "https://ffbeacon.com",
  htmlChildTags: ["HEAD", "BODY"],
  bodyChildTags: ["A", "DIV", "SCRIPT", "NEXT-ROUTE-ANNOUNCER"],
  extensionUrls: [],
  scriptUrls: ["https://ffbeacon.com/_next/a.js", "https://www.googletagmanager.com/gtag/js"],
  viewportWidth: 390.4,
  msSinceStart: 812.7,
  pendingMutations: [],
  htmlClassName: "font-a font-b",
};

/** A stand-in element: tag, classes and children, wired to its parent. */
function el(tag: string, className = "", children: ElementLike[] = []): ElementLike {
  const node = { nodeType: 1, tagName: tag.toUpperCase(), className, children, parentElement: null };
  for (const child of children) child.parentElement = node;
  return node;
}

const HYDRATION = { kind: "error" as const, message: "Minified React error #418", stack: "" };

const error = { kind: "error" as const, message: "Boom", stack: "Error: Boom\n at x" };

describe("the rebuilt part of the page", () => {
  it("names an element by its tag and at most three safe class names", () => {
    expect(describeElement(el("div", "ss-chrome flex min-h-[44px] gap-3"))).toBe(
      "div.ss-chrome.flex.min-h-[44px]",
    );
    // A class with a character outside the allow list is left out, not cleaned.
    expect(describeElement(el("p", 'a@b.co "quoted" ok'))).toBe("p.ok");
    expect(describeElement({ tagName: "svg", className: { baseVal: "x" }, children: [] })).toBe("svg");
    expect(describeElement(el("div", "x".repeat(41)))).toBe("div");
    expect(describeElement(el("d iv"))).toBe("unknown");
  });

  it("finds the first place the two sides differ by tag, walking down", () => {
    const server = [el("div", "row", [el("ul", "", [el("li"), el("li")])])];
    const browser = [el("div", "row", [el("ul", "", [el("li"), el("a", "link")])])];
    expect(firstDifference(server, browser)).toEqual({
      path: ["div.row", "ul"],
      server: "li",
      browser: "a.link",
    });
  });

  it("says none where one side has no element, and ignores scripts and classes", () => {
    expect(firstDifference([el("p")], [el("p"), el("span")])).toEqual({
      path: [],
      server: "none",
      browser: "span",
    });
    const server = [el("div", "a", [el("script"), el("p")])];
    const browser = [el("div", "b", [el("p")])];
    expect(firstDifference(server, browser)).toBeNull();
  });

  it("stops at its budget on a huge tree", () => {
    // The only difference is the last of 5,000 children, past the budget.
    const wide = (last: string) => [
      el("div", "", Array.from({ length: 5000 }, (_, i) => el(i === 4999 ? last : "p"))),
    ];
    expect(firstDifference(wide("p"), wide("span"))).toBeNull();
    expect(firstDifference(wide("p"), wide("span"), [], { left: 10_000 })).not.toBeNull();
  });

  it("reads where, what was removed and what was built from the pending changes", () => {
    const oldRow = el("section", "old", [el("p")]);
    const newRow = el("section", "new", [el("h2")]);
    const target = el("article", "sheet");
    el("main", "", [target]);
    const rebuilt = rebuiltFrom([
      { target: el("head"), removedNodes: [], addedNodes: [el("link")] },
      { target, removedNodes: [{ nodeType: 8 }, oldRow, { nodeType: 3 }], addedNodes: [] },
      { target, removedNodes: [], addedNodes: [newRow, el("script")] },
    ]);
    expect(rebuilt).toEqual({
      where: ["main", "article.sheet"],
      server: ["section.old"],
      browser: ["section.new"],
      difference: { path: ["section.new"], server: "p", browser: "h2" },
    });
  });

  it("is null when nothing was removed, or a node was only moved", () => {
    const moved = el("div");
    const target = el("main");
    expect(rebuiltFrom([])).toBeNull();
    expect(rebuiltFrom([{ target, removedNodes: [], addedNodes: [el("div")] }])).toBeNull();
    expect(rebuiltFrom([{ target, removedNodes: [moved], addedNodes: [moved] }])).toBeNull();
  });

  it("picks the parent that was rebuilt over one that only reordered more children", () => {
    const shuffled = [el("li"), el("li"), el("li")];
    const list = el("ul");
    const sheet = el("article");
    const rebuilt = rebuiltFrom([
      { target: list, removedNodes: shuffled, addedNodes: [...shuffled].reverse() },
      { target: sheet, removedNodes: [el("p")], addedNodes: [el("h2")] },
    ]);
    expect(rebuilt).toMatchObject({ where: ["article"], server: ["p"], browser: ["h2"] });
  });

  it("caps its lists and sends only allow-listed characters", () => {
    const target = el("main");
    const rebuilt = rebuiltFrom([
      {
        target,
        removedNodes: Array.from({ length: 30 }, (_, i) => el("div", `c${i} ${"y".repeat(40)} z`)),
        addedNodes: [],
      },
    ]);
    expect(rebuilt?.server).toHaveLength(REPORT_CAPS.descriptorItems);
    for (const item of [...(rebuilt?.server ?? []), ...(rebuilt?.where ?? [])]) {
      expect(item.length).toBeLessThanOrEqual(REPORT_CAPS.descriptor);
      expect(item).toMatch(DESCRIPTOR_PATTERN);
    }
  });

  it("is reported for a hydration error only", () => {
    const target = el("main");
    const pendingMutations = [{ target, removedNodes: [el("p")], addedNodes: [el("span")] }];
    expect(buildClientReport(HYDRATION, { ...page, pendingMutations }).rebuilt).toMatchObject({
      server: ["p"],
      browser: ["span"],
    });
    expect(buildClientReport(error, { ...page, pendingMutations }).rebuilt).toBeNull();
    expect(buildClientReport(HYDRATION, page).rebuilt).toBeNull();
  });

  it("notices a page the browser is translating", () => {
    expect(isTranslated("font-a translated-ltr")).toBe(true);
    expect(isTranslated("translated-rtl")).toBe(true);
    expect(isTranslated("not-translated-ltr-here")).toBe(false);
    expect(buildClientReport(error, page).translated).toBe(false);
    expect(buildClientReport(error, { ...page, htmlClassName: "translated-ltr" }).translated).toBe(true);
  });
});

describe("buildClientReport", () => {
  it("reports a clean page as clean", () => {
    const report = buildClientReport(error, page);
    expect(report.extension).toEqual({ detected: false, ids: [] });
    expect(report.htmlTags).toEqual([]);
    expect(report.bodyTags).toEqual([]);
    expect(report.foreignScripts).toBe(1);
    expect(report.viewportWidth).toBe(390);
    expect(report.msSinceStart).toBe(813);
  });

  it("finds extension content and unexpected tags", () => {
    const report = buildClientReport(error, {
      ...page,
      htmlChildTags: ["DIV", "HEAD", "BODY", "GRAMMARLY-DESKTOP"],
      bodyChildTags: ["DIV", "LOOM-BAR"],
      extensionUrls: ["chrome-extension://abcdef/x.js", "moz-extension://1234-5678/y.css"],
    });
    expect(report.extension).toEqual({ detected: true, ids: ["abcdef", "1234-5678"] });
    expect(report.htmlTags).toEqual(["before-head:div", "grammarly-desktop"]);
    expect(report.bodyTags).toEqual(["loom-bar"]);
  });

  it("caps every list and string, and drops the query string", () => {
    const report = buildClientReport(
      { kind: "error", message: "m".repeat(5000), stack: "s".repeat(500) + "\n1\n2\n3\n4\n5\n6\n7" },
      {
        ...page,
        pathname: "/x?secret=1#top",
        extensionUrls: Array.from({ length: 30 }, (_, i) => `chrome-extension://${"a".repeat(90)}${i}/x`),
        bodyChildTags: Array.from({ length: 30 }, (_, i) => `x-${i}-${"y".repeat(90)}`),
      },
    );
    expect(report.message).toHaveLength(REPORT_CAPS.message);
    expect(report.stack.split("\n")).toHaveLength(REPORT_CAPS.stackLines);
    expect(report.stack.split("\n")[0]).toHaveLength(REPORT_CAPS.stackLine);
    expect(report.path).toBe("/x");
    expect(report.extension.ids.length).toBeLessThanOrEqual(REPORT_CAPS.listItems);
    expect(report.bodyTags).toHaveLength(REPORT_CAPS.listItems);
    expect(new TextEncoder().encode(JSON.stringify(report)).length).toBeLessThan(REPORT_CAPS.bodyBytes);
  });
});

describe("scrubText", () => {
  it("cuts query strings and emails, keeping line numbers", () => {
    expect(scrubText("at f (https://ffbeacon.com/a.js?dpl=abc:1:234)")).toBe(
      "at f (https://ffbeacon.com/a.js:1:234)",
    );
    expect(scrubText("GET /leagues?username=sam failed for sam@example.com")).toBe(
      "GET /leagues failed for [email]",
    );
  });

  it("keeps React's own error link and its arguments", () => {
    const message =
      "Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for more";
    expect(scrubText(message)).toBe(message);
    expect(isHydrationMessage(message)).toBe(true);
  });
});

describe("hostile text", () => {
  const bad = ["one", String.fromCharCode(10), "two", String.fromCharCode(0), String.fromCharCode(0xd800)];

  it("turns control characters into spaces and drops half a surrogate pair", () => {
    expect(scrubText(bad.join(""))).toBe("one two ");
  });

  it("leaves no half pair at the cap", () => {
    const face = String.fromCodePoint(0x1f600);
    const report = buildClientReport(
      { kind: "error", message: "m".repeat(REPORT_CAPS.message - 1) + face, stack: "" },
      page,
    );
    expect(report.message).toBe("m".repeat(REPORT_CAPS.message - 1));
  });

  it("drops a tag name the route would refuse, not the report", () => {
    const report = buildClientReport(error, {
      ...page,
      htmlChildTags: ["HEAD", "BODY", "A<B", "DIV"],
      bodyChildTags: ["X-" + String.fromCharCode(0xe9), "LOOM-BAR"],
    });
    expect(report.htmlTags).toEqual(["div"]);
    expect(report.bodyTags).toEqual(["loom-bar"]);
  });
});

describe("isOutsideScript", () => {
  it("is true only when every script URL is elsewhere", () => {
    const other = "at a (https://cdn.example/x.js:1:2)";
    expect(isOutsideScript(other, "ffbeacon.com")).toBe(true);
    expect(isOutsideScript(other + " at https://ffbeacon.com/a.js:1:1", "ffbeacon.com")).toBe(false);
    expect(isOutsideScript("Error: x", "ffbeacon.com")).toBe(false);
  });
});

describe("classifyNoise", () => {
  it("flags a stack that is entirely inside an extension", () => {
    expect(classifyNoise("x", "Error: x\n at a (chrome-extension://abc/c.js:1:2)")).toBe(
      "extension_stack",
    );
  });

  it("does not flag a stack that passes through our code", () => {
    expect(
      classifyNoise("x", "at a (chrome-extension://abc/c.js:1:2)\n at b (https://ffbeacon.com/a.js:1:2)"),
    ).toBeNull();
  });

  it("flags Script error with no stack only", () => {
    expect(classifyNoise("Script error.", "")).toBe("script_error");
    expect(classifyNoise("Script error.", "at https://ffbeacon.com/a.js:1:1")).toBeNull();
    expect(classifyNoise("ResizeObserver loop limit exceeded", "")).toBe("browser_notice");
  });
});

describe("createReporter", () => {
  it("gives noise one send of its own, outside the three", () => {
    const sent: string[] = [];
    const report = createReporter({ snapshot: () => page, send: (body) => sent.push(body) });
    for (const message of ["Script error.", "ResizeObserver loop limit exceeded", "a", "b", "c", "d"]) {
      report("error", message, "");
    }
    expect(sent.map((body) => JSON.parse(body).message)).toEqual(["Script error.", "a", "b", "c"]);
  });

  it("sends at most three, never one message twice, and never throws", () => {
    const sent: string[] = [];
    const report = createReporter({ snapshot: () => page, send: (body) => sent.push(body) });
    for (const message of ["a", "a", "b", "c", "d"]) report("error", message, "");
    expect(sent.map((body) => JSON.parse(body).message)).toEqual(["a", "b", "c"]);

    const broken = createReporter({
      snapshot: () => {
        throw new Error("no document");
      },
      send: () => {},
    });
    expect(() => broken("error", "a", "")).not.toThrow();
  });
});

describe("a draft card address", () => {
  it("is masked in the path, the message and the stack", () => {
    const token = "0123456789abcdef".repeat(2);
    const report = buildClientReport(
      {
        kind: "error",
        message: `Failed to load /api/og/draft-card/${token}/story`,
        stack: `Error: x\n at f (https://ffbeacon.com/draft-card/${token}:12:5)`,
      },
      { ...page, pathname: `/draft-card/${token}` },
    );
    expect(report.path).toBe("/draft-card/[token]");
    expect(report.message).toBe("Failed to load /api/og/draft-card/[token]/story");
    expect(report.stack).toContain("/draft-card/[token]:12:5");
    expect(JSON.stringify(report)).not.toContain(token);
    // The server scrubs the path again with this.
    expect(scrubText(`/draft-card/${token}`)).toBe("/draft-card/[token]");
    expect(scrubText("/draft-card/[token]")).toBe("/draft-card/[token]");
  });

  it("never carries a mock draft room's code", () => {
    const code = "abc123def4";
    const report = buildClientReport(
      {
        kind: "error",
        message: `Failed to load /api/mock-draft/${code}/picks`,
        stack: `Error: x\n at f (https://ffbeacon.com/mock-draft/${code}:12:5)`,
      },
      { ...page, pathname: `/mock-draft/${code}/results` },
    );
    expect(report.path).toBe("/mock-draft/[code]/results");
    expect(JSON.stringify(report)).not.toContain(code);
    expect(scrubText("/mock-draft/new")).toBe("/mock-draft/new");
    expect(scrubText("/admin/mock-draft/reports")).toBe("/admin/mock-draft/reports");
  });
});
