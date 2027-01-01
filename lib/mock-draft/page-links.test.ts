/**
 * Every address the mock draft screens link to is a page or route that exists,
 * and the links into the results page and the landing page are spelled as here.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const ROOTS = ["components/mock-draft", "app/mock-draft", "app/tools/mock-draft"];
/** Links built outside those folders. */
const LIB_FILES = [
  "lib/mock-draft/run-again.ts",
  "lib/mock-draft/invite-links.ts",
  "lib/listed-tools.ts",
  "lib/nav-tree.ts",
];
const allFiles = () => [...ROOTS.flatMap(sources), ...LIB_FILES];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.|fixtures|test-dom/.test(entry.name) ? [path] : [];
  });
}

const read = (path: string) => readFileSync(path, "utf8");

/** Addresses written in quotes or a template, with every filled part as [x]. */
function addresses(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  return [...code.matchAll(/(["'`])(?:\$\{[\w.]*origin\})?(\/(?:tools\/)?mock-draft(?:\/(?:\$\{[^}]*\}|[\w-]+))*)(?=\1|[?#$])/g)].map(
    (match) => match[2].replace(/\$\{[^}]*\}/g, "[x]"),
  );
}

const exists = (address: string) => {
  const dir = "app" + address.replace("[x]", "[code]");
  return existsSync(`${dir}/page.tsx`) || existsSync(`${dir}/route.tsx`);
};

it("links only to addresses that exist", () => {
  const found = allFiles().flatMap((file) => addresses(read(file)).map((to) => ({ file, to })));
  expect(found.length).toBeGreaterThan(10);
  expect(found.filter(({ to }) => !exists(to))).toEqual([]);
});

it.each([
  ["components/mock-draft/room/room-shell.tsx", "/mock-draft/[x]/results"],
  ["components/mock-draft/room/room-notices.tsx", "/tools/mock-draft"],
  ["components/mock-draft/room/room-notices.tsx", "/mock-draft/new"],
  ["components/mock-draft/room/lobby-room.tsx", "/mock-draft/[x]"],
  ["lib/mock-draft/run-again.ts", "/mock-draft/new"],
  ["lib/mock-draft/invite-links.ts", "/mock-draft/[x]"],
  ["lib/listed-tools.ts", "/tools/mock-draft"],
  ["lib/nav-tree.ts", "/tools/mock-draft"],
  ["components/mock-draft/results/results-view.tsx", "/mock-draft/[x]/results"],
  ["components/mock-draft/setup/setup-form.tsx", "/tools/mock-draft"],
  ["app/mock-draft/[code]/results/signed-out-results.tsx", "/mock-draft/[x]/results"],
])("%s links to %s", (file, address) => {
  expect(addresses(read(file))).toContain(address);
});

it.each([
  [
    "/mock-draft/[x]/results",
    [
      "app/mock-draft/[code]/results/page.tsx",
      "app/mock-draft/[code]/results/signed-out-results.tsx",
      "components/mock-draft/results/results-view.tsx",
      "components/mock-draft/room/room-shell.tsx",
    ],
  ],
  [
    "/tools/mock-draft",
    [
      "app/tools/mock-draft/page.tsx",
      "components/mock-draft/room/room-notices.tsx",
      "components/mock-draft/setup/setup-form.tsx",
      "components/mock-draft/share/draft-card-page.tsx",
      "lib/listed-tools.ts",
      "lib/nav-tree.ts",
    ],
  ],
])("knows every file that links to %s", (address, files) => {
  expect(allFiles().filter((file) => addresses(read(file)).includes(address)).sort()).toEqual(files);
});
