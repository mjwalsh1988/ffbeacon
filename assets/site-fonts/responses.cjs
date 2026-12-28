/**
 * What Google Fonts answers for the three site fonts, saved so a build never
 * asks Google. next.config.ts hands this file to next/font/google.
 *
 * Why: Google now and then answers with font addresses that have no file
 * extension. The Next 15 font loader crashes on those and the deploy fails
 * (vercel/next.js issue 99114, 2026-12-27). It also asks once for the server
 * and once for the browser, and two different answers would leave a font out.
 *
 * Each .css file is Google's own answer with the addresses pointed at the
 * .woff2 files here. The keys are the addresses next/font asks for.
 *
 * After changing a font, weight or style in app/layout.tsx, the build stops
 * with "Missing mocked response for URL". Open that address with a current
 * Chrome user agent, save the answer and its files here, and add the key.
 *
 * After replacing a file here under the same name, clear .next/cache and deploy
 * once without the build cache. That cache does not watch these files.
 */

// Next loads this file with require(), so it has to be a CommonJS module.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require("node:fs");
// CommonJS for the same reason as above.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("node:path");

// The loader reads a file from disk only when its address starts with "/", so
// a Windows drive letter comes off.
const FONT_DIR = __dirname.replace(/^[a-z]:/i, "").replaceAll("\\", "/");

function answer(file) {
  return readFileSync(path.join(__dirname, file), "utf8").replaceAll("FONT_DIR", FONT_DIR);
}

module.exports = {
  "https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@900&display=swap":
    answer("big-shoulders.css"),
  "https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;700&display=swap":
    answer("schibsted-grotesk.css"),
  "https://fonts.googleapis.com/css2?family=Martian+Mono:wght@400;600&display=swap":
    answer("martian-mono.css"),
};
