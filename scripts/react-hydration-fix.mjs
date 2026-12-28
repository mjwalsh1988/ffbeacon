/**
 * Adds React's own hydration fix to the React that ships inside Next 15.
 *
 * The bug: a piece of a streamed page that arrives while React is waiting on it
 * makes React retry an element without moving its place in the server HTML back.
 * The next lookup misses, React reports error 418 on a page that matches, and
 * the whole page is thrown away and drawn again. It can happen on any page.
 *
 * The fix is facebook/react pull request 35494, merged 2026-01-13. Next ships it
 * from 16.2; no Next 15 release has it. The lines below are copied from
 * the React bundle in next 16.2.0.
 *
 * Runs before every build (package.json "build"):
 *   - unfixed file: the lines are added
 *   - fixed file (this ran before, or Next was upgraded): nothing to do
 *   - anything else: the build stops, because the fix would be missing
 *
 * It also clears the webpack cache when it adds the lines or has not cleared it
 * for this FIX_ID. That cache trusts a package whose
 * version number has not changed, so it would go on serving the unfixed React.
 * Raise FIX_ID when the lines change, or when this script is removed while
 * still on Next 15 clear the build cache by hand.
 *
 * Delete this file, its test and the build step after moving to Next 16.2.
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FIX_ID = "react-35494-1";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The two builds of react-dom, and what each one calls the retried element. */
export const TARGETS = [
  { file: "react-dom-client.production.js", variable: "next" },
  { file: "react-dom-client.development.js", variable: "unitOfWork" },
];

export function bundlePath(file) {
  return path.join(ROOT, "node_modules/next/dist/compiled/react-dom/cjs", file);
}

/** The bundle with the fix in it. Throws when the code is not what is expected. */
export function applyFix(source, variable) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const text = source.replaceAll("\r\n", "\n");

  const fixed = new RegExp(
    `resetHooksOnUnwind\\(${variable}\\);\\s+var fiber = ${variable};\\s+fiber === hydrationParentFiber &&`,
  );
  if (fixed.test(text)) return source;

  const unfixed = new RegExp(
    `( +)(resetHooksOnUnwind\\(${variable}\\);\\n)(?= +default:\\n +unwindInterruptedWork\\(current, ${variable}\\),)`,
    "g",
  );
  const places = text.match(unfixed)?.length ?? 0;
  if (places !== 1) {
    throw new Error(`expected one place to add the React hydration fix, found ${places}`);
  }
  return text
    .replace(unfixed, (_match, pad, reset) =>
      [
        `${pad}${reset.trimEnd()}`,
        `${pad}var fiber = ${variable};`,
        `${pad}fiber === hydrationParentFiber &&`,
        `${pad}  (isHydrating`,
        `${pad}    ? (popToNextHostParent(fiber),`,
        `${pad}      5 === fiber.tag &&`,
        `${pad}        null != fiber.stateNode &&`,
        `${pad}        (nextHydratableInstance = fiber.stateNode))`,
        `${pad}    : (popToNextHostParent(fiber), (isHydrating = !0)));`,
        "",
      ].join("\n"),
    )
    .replaceAll("\n", eol);
}

function main() {
  // Work out both files first, so a surprise in one leaves both untouched.
  const results = TARGETS.map(({ file, variable }) => {
    const target = bundlePath(file);
    const source = readFileSync(target, "utf8");
    return { target, source, output: applyFix(source, variable) };
  });
  for (const { target, source, output } of results) {
    if (output !== source) writeFileSync(target, output);
  }

  const cacheDir = path.join(ROOT, ".next/cache");
  const stamp = path.join(cacheDir, "react-hydration-fix");
  // A file that was unfixed until now may have been built into the cache since the stamp.
  const cacheIsCurrent =
    results.every(({ source, output }) => source === output) &&
    existsSync(stamp) &&
    readFileSync(stamp, "utf8") === FIX_ID;
  if (!cacheIsCurrent) {
    rmSync(path.join(cacheDir, "webpack"), { recursive: true, force: true });
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(stamp, FIX_ID);
  }
  console.log(
    `React hydration fix: in place${cacheIsCurrent ? "" : ", old webpack cache cleared"}.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
