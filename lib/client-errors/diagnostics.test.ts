import { describe, expect, it } from "vitest";
import {
  buildClientReport,
  classifyNoise,
  createReporter,
  isHydrationMessage,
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
};

const error = { kind: "error" as const, message: "Boom", stack: "Error: Boom\n at x" };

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
