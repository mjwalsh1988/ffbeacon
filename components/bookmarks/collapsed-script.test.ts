import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BOOKMARK_BAR_INIT_SCRIPT, BOOKMARK_BAR_STORAGE_KEY } from "./collapsed-script";

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const isClientFile = (source: string) => /^\s*["']use client["']/m.test(source);

describe("the bookmark bar script in <head>", () => {
  it("reads the key the bar writes", () => {
    expect(BOOKMARK_BAR_INIT_SCRIPT).toContain(JSON.stringify(BOOKMARK_BAR_STORAGE_KEY));
  });

  // <head> must never wait for JavaScript. See the note in collapsed-script.ts.
  it("no value or component inside <head> comes from a client file", () => {
    const layout = read("app/layout.tsx");
    const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
    expect(head).toContain("BOOKMARK_BAR_INIT_SCRIPT");

    const imports = [...layout.matchAll(/import \{([^}]+)\} from "@\/([^"]+)"/g)];
    const usedInHead = imports.filter(([, names]) =>
      names!.split(",").some((name) => {
        const plain = name.replace("type ", "").trim();
        return plain !== "" && new RegExp(`\\b${plain}\\b`).test(head);
      }),
    );
    expect(usedInHead.length).toBeGreaterThan(1);
    for (const [, , file] of usedInHead) {
      const found = [`${file}.ts`, `${file}.tsx`].find((f) => existsSync(path.join(root, f)));
      expect(found, `${file} was not found`).toBeDefined();
      expect(isClientFile(read(found!)), `${found} is a client file`).toBe(false);
    }
  });
});
