// Plans the build batches for the fix phase.
//
// Reads audit/findings.json and audit/fix/index.json, writes audit/fix/batches.json.
// A batch is a list of issue numbers that one build agent takes, followed by one
// review agent. Issues are grouped by the audit piece that found them (pieces map
// to feature areas, so a batch stays inside a few related files), then ordered by
// their first file so each batch is as file-coherent as possible.
//
// High issues are not batched here. The orchestrator runs those one at a time.
//
// Run: node audit/tools/make-fix-batches.js

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const findings = JSON.parse(fs.readFileSync(path.join(root, "findings.json"), "utf8"));
const index = JSON.parse(fs.readFileSync(path.join(root, "fix", "index.json"), "utf8"));
const decision = new Map(index.map((i) => [i.number, i.decision]));

const pathRe =
  /(?:app|lib|components|scripts|supabase|docs|public|hooks|data)\/[\w\-./[\]()@]+\.\w+|(?:package|vercel|tsconfig)\.json|next\.config\.ts|middleware\.ts|tailwind\.config\.ts/g;

function firstFile(issue) {
  const where = String(issue.where || "").replace(/\\/g, "/");
  const m = where.match(pathRe);
  if (m) return m[0];
  const f = (issue.files || []).find((p) => p.includes("/"));
  return f || (issue.files || [])[0] || "zzz";
}

function piece(key) {
  // Z01-1-BUG-03 -> Z01-1, Z11-2-B-01 -> Z11-2, COPY-03-12 -> COPY-03, WF07-WF-02 -> WF07
  const z = key.match(/^(Z\d+-\d+)/);
  if (z) return z[1];
  const w = key.match(/^(WF\d+)/);
  if (w) return w[1];
  const d = key.match(/^([A-Z]+-\d+)/);
  return d ? d[1] : key;
}

const tiers = [
  { id: "M", priorities: ["Medium"], size: 9 },
  { id: "L", priorities: ["Low", "Suggestion"], size: 16 },
];

const batches = [];
for (const tier of tiers) {
  const groups = new Map();
  for (const issue of findings.issues) {
    if (decision.get(issue.number) === "SKIP") continue;
    if (!tier.priorities.includes(issue.priority)) continue;
    const p = piece(issue.key);
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(issue);
  }
  for (const p of [...groups.keys()].sort()) {
    const list = groups.get(p).sort((a, b) => {
      const fa = firstFile(a);
      const fb = firstFile(b);
      return fa < fb ? -1 : fa > fb ? 1 : a.number - b.number;
    });
    const size = p.startsWith("COPY") ? 24 : tier.size;
    const parts = Math.ceil(list.length / size);
    const per = Math.ceil(list.length / parts);
    for (let k = 0; k < parts; k++) {
      const chunk = list.slice(k * per, (k + 1) * per);
      batches.push({
        id: tier.id + "-" + p + "-" + (k + 1),
        tier: tier.id,
        piece: p,
        issues: chunk.map((i) => i.number),
        files: [...new Set(chunk.map(firstFile))],
      });
    }
  }
}

fs.writeFileSync(path.join(root, "fix", "batches.json"), JSON.stringify(batches, null, 1));
const n = (t) => batches.filter((b) => b.tier === t);
for (const t of ["M", "L"]) {
  console.log(t, "batches", n(t).length, "issues", n(t).reduce((s, b) => s + b.issues.length, 0));
}
