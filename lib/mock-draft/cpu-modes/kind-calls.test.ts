/**
 * App code always says which draft kind a room is, so a new kind never falls back to
 * another kind's modes. The functions keep a default only for tests. Also finds modes
 * named in ways modes-guard.test.ts does not look for.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { CPU_MODES } from ".";

const ROOTS = ["lib/mock-draft", "app/mock-draft", "app/admin/mock-draft", "app/api/mock-draft", "app/tools/mock-draft", "components/mock-draft"];
const HOME = join("lib", "mock-draft", "cpu-modes") + sep;

const files = ROOTS.flatMap((root) =>
  readdirSync(join(process.cwd(), root), { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && /\.tsx?$/.test(file.name) && !/\.test\.tsx?$/.test(file.name))
    .map((file) => relative(process.cwd(), join(file.parentPath, file.name))),
).concat(join("scripts", "mock-draft-cpu-sim.ts"));

/** The text without comments, so a comment may talk about a mode. */
const codeOf = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");

const slugs = CPU_MODES.map((mode) => mode.slug).join("|");
/** An ordinary word on its own, so it counts only in quotes or as the text of an element. */
const COMMON = new Set(["Balanced"]);
const labels = CPU_MODES.map((mode) => mode.label);
const NAMED = [
  new RegExp(`\\.(?:${slugs})\\b`),
  new RegExp(`\\b(?:${labels.filter((label) => !COMMON.has(label)).join("|")})\\b`),
  new RegExp(`["'\`>]\\s*(?:${labels.filter((label) => COMMON.has(label)).join("|")})\\s*["'\`<]`),
];
const names = (code: string) => NAMED.some((pattern) => pattern.test(code));

/** Calls that leave the kind out. */
function withoutKind(code: string): string[] {
  const calls = [...code.matchAll(/(?<!function )\b(chooseCpuPick|resolveRoomCpu)\(\{([\s\S]*?)\}\s*\)/g)];
  return [
    ...calls.filter(([, , body]) => !/\bkind\b/.test(body)).map(([, name]) => name),
    ...[...code.matchAll(/\btakeoverCpuMode\(\s*\)/g)].map(([call]) => call),
  ];
}

describe("app code", () => {
  it("passes the draft kind to every call that picks a mode", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files.flatMap((file) => withoutKind(codeOf(file)).map((call) => `${file}: ${call}`))).toEqual([]);
  });

  it("does not name a mode as a property or in a sentence", () => {
    const outside = files.filter((file) => !file.startsWith(HOME));
    expect(outside.filter((file) => names(codeOf(file)))).toEqual([]);
  });

  it("would catch each of those", () => {
    expect(withoutKind("chooseCpuPick({ roomId, seat })")).toHaveLength(1);
    expect(withoutKind("resolveRoomCpu({ roomId, kind: room.kind })")).toEqual([]);
    expect(withoutKind("takeoverCpuMode()")).toHaveLength(1);
    for (const code of ["weights.modes.win_now", "<p>Competitor</p>", '"A Competitor team"', "<b>Balanced</b>"]) {
      expect(names(code)).toBe(true);
    }
    expect(names('"A Balanced diet"')).toBe(false);
  });
});
