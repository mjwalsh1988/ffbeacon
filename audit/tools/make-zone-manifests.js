// Builds one file list per audit piece from the zone map. Read-only on the repo
// except for writing the lists under audit/recon/zones/.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const repo = process.argv[2];
const map = fs.readFileSync(path.join(repo, "audit/recon/data-layer-and-zones.md"), "utf8").split(/\r?\n/);

const zones = [];
for (let i = 0; i < map.length; i++) {
  const head = /^(Z\d\d) (.+)$/.exec(map[i]);
  if (!head) continue;
  const size = map[i + 1] || "";
  const owns = map[i + 2] || "";
  const split = /split in (\d+)/.exec(size);
  if (!owns.startsWith("- Owns: ")) continue;
  const prefixes = owns
    .slice(8)
    .split(", ")
    .map((s) => s.trim().replace(/\*$/, ""))
    .filter(Boolean);
  zones.push({ id: head[1], title: head[2], parts: split ? Number(split[1]) : 1, prefixes, files: [] });
}

const tracked = execFileSync("git", ["-C", repo, "ls-files"], { encoding: "utf8", maxBuffer: 1 << 28 })
  .split(/\r?\n/)
  .filter(Boolean);

const roots = ["app/", "components/", "lib/", "scripts/", "supabase/"];
const skip = (f) =>
  /\.test\.(ts|tsx)$/.test(f) ||
  /__fixtures__\//.test(f) ||
  /\/golden\//.test(f) ||
  f === "lib/database.types.ts" ||
  /\.(png|jpg|jpeg|webp|avif|ico|svg|woff2?|ttf|gif)$/.test(f);

let unmatched = 0;
for (const f of tracked) {
  if (!roots.some((r) => f.startsWith(r))) continue;
  if (skip(f)) continue;
  let best = null;
  let bestLen = -1;
  for (const z of zones) {
    for (const p of z.prefixes) {
      if (f.startsWith(p) && p.length > bestLen) {
        best = z;
        bestLen = p.length;
      }
    }
  }
  if (!best) {
    unmatched++;
    continue;
  }
  let lines = 0;
  try {
    lines = fs.readFileSync(path.join(repo, f), "utf8").split("\n").length;
  } catch {
    continue;
  }
  best.files.push({ f, lines });
}

const outDir = path.join(repo, "audit/recon/zones");
fs.mkdirSync(outDir, { recursive: true });
const summary = [];
for (const z of zones) {
  z.files.sort((a, b) => (a.f < b.f ? -1 : 1));
  const total = z.files.reduce((n, x) => n + x.lines, 0);
  const target = total / z.parts;
  let part = 1;
  let acc = 0;
  let bucket = [];
  const flush = () => {
    const name = `${z.id}-${part}`;
    const n = bucket.reduce((s, x) => s + x.lines, 0);
    fs.writeFileSync(
      path.join(outDir, `${name}.txt`),
      bucket.map((x) => `${x.f}\t${x.lines}`).join("\n") + "\n",
    );
    summary.push({ piece: name, zone: z.id, title: z.title, parts: z.parts, files: bucket.length, lines: n });
    bucket = [];
  };
  for (const x of z.files) {
    bucket.push(x);
    acc += x.lines;
    if (acc >= target * part && part < z.parts) {
      flush();
      part++;
    }
  }
  if (bucket.length) flush();
}
fs.writeFileSync(path.join(outDir, "pieces.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ unmatched, pieces: summary.map((s) => `${s.piece}:${s.files}f/${s.lines}l`) }));
