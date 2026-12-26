// Phase 3: merge duplicates, assign permanent numbers, write audit/FINDINGS.md and audit/findings.json.
// Numbers are stable: an existing audit/findings.json keeps its numbers and new issues get the next ones.
const fs = require("fs");
const path = require("path");
const repo = process.argv[2];
const A = (p) => path.join(repo, "audit", p);
const all = JSON.parse(fs.readFileSync(A("recon/all-findings.json"), "utf8"));
const byId = new Map(all.map((x) => [x.id, x]));
const RANK = ["Critical", "High", "Medium", "Low", "Suggestion"];
const one = (s) => (s || "").replace(/\s+/g, " ").trim();

// Union duplicates.
const parent = new Map();
const find = (a) => {
  while (parent.has(a) && parent.get(a) !== a) a = parent.get(a);
  return a;
};
const preferred = new Set();
const related = [];
const whyDup = new Map();
for (const f of fs.readdirSync(A("recon/clusters")).filter((x) => x.endsWith(".json"))) {
  let c;
  try {
    c = JSON.parse(fs.readFileSync(A("recon/clusters/" + f), "utf8"));
  } catch (e) {
    console.error("BAD CLUSTER FILE", f, e.message);
    continue;
  }
  for (const d of c.duplicates || []) {
    const ids = [d.primary, ...(d.others || [])].filter((id) => byId.has(id) && byId.get(id).status !== "REFUTED");
    if (ids.length < 2) continue;
    if (ids[0] === d.primary) preferred.add(d.primary);
    const root = find(ids[0]);
    for (const id of ids.slice(1)) parent.set(find(id), root);
    parent.set(root, root);
    whyDup.set(root, one(d.why));
  }
  for (const r of c.related || []) related.push((r.ids || []).filter((id) => byId.has(id)));
}

const CATS = [
  [/micro/i, "Microcopy"], [/secur/i, "Security"], [/write flow/i, "Write flows"], [/database/i, "Database"],
  [/access/i, "Accessibility"], [/visual/i, "Visual and design"], [/seo/i, "SEO"], [/data acc/i, "Data accuracy"],
  [/priv/i, "Privacy and trust"], [/perf/i, "Performance"], [/wiring/i, "Wiring"], [/state|resil/i, "States and resilience"],
  [/health/i, "Code health"], [/bug/i, "General bugs"],
];
const cat = (s) => (CATS.find(([re]) => re.test(s || "")) || [null, "General bugs"])[1];

const groups = new Map();
for (const x of all) {
  if (x.status === "REFUTED") continue;
  const root = parent.has(x.id) ? find(x.id) : x.id;
  (groups.get(root) || groups.set(root, []).get(root)).push(x);
}

const issues = [];
for (const [root, members] of groups) {
  const primary = members.find((m) => preferred.has(m.id)) || members.slice().sort((a, b) => one(b["what is wrong"]).length - one(a["what is wrong"]).length)[0];
  const sev = members.map((m) => m.finalSeverity).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0];
  const statuses = members.map((m) => m.status);
  const needs = statuses.some((s) => s !== "CONFIRMED");
  const vs = primary.verdicts;
  const notes = [];
  for (const v of vs) {
    if (/^no/i.test(one(v.location))) notes.push("Location corrected by a verifier: " + one(v.location).replace(/^no,?\s*/i, ""));
    if (v.fix && !/^safe as proposed/i.test(one(v.fix))) notes.push("Verifier on the fix: " + one(v.fix));
    if (v.verdict !== "CONFIRMED") notes.push(`Verifier (${v.verdict.toLowerCase()}): ` + one(v.reason));
  }
  const loc = one(primary.location);
  const files = [...new Set(members.flatMap((m) => (one(m.location).match(/[\w@.\[\]()\-\/]+\.(?:tsx?|sql|json|css|mjs|js|md|ps1)/g) || [])))].slice(0, 6);
  issues.push({
    key: primary.id,
    sources: members.map((m) => m.id).sort(),
    category: cat(primary.category),
    priority: sev,
    title: one(primary.title),
    what: one(primary["what is wrong"]),
    where: loc,
    evidence: one(primary.evidence),
    checked: one(primary["how checked"]) || "code trace only",
    fix: one(primary["proposed fix"]),
    risk: one(primary["what the fix could break"]),
    dbChange: /^yes/i.test(one(primary["needs database change"])),
    effort: (one(primary.effort).match(/small|medium|large/i) || ["medium"])[0].toLowerCase(),
    confidence: one(primary.confidence),
    before: primary.before ? one(primary.before).replace(/^"|"$/g, "") : undefined,
    after: primary.after ? one(primary.after).replace(/^"|"$/g, "") : undefined,
    verification: needs ? "Needs my input" : `Confirmed by ${Math.max(1, vs.length)} independent verifier${vs.length > 1 ? "s" : ""}`,
    needsInput: needs,
    verifierNotes: [...new Set(notes)].slice(0, 4),
    mergedWhy: members.length > 1 ? whyDup.get(root) || "" : "",
    files,
  });
}

// Stable numbering.
let prior = [];
try {
  prior = JSON.parse(fs.readFileSync(A("findings.json"), "utf8")).issues || [];
} catch {}
const priorNum = new Map();
for (const p of prior) for (const s of p.sources) priorNum.set(s, p.number);
let next = prior.reduce((n, p) => Math.max(n, p.number), 0) + 1;
issues.sort((a, b) => RANK.indexOf(a.priority) - RANK.indexOf(b.priority) || a.category.localeCompare(b.category) || a.key.localeCompare(b.key));
const taken = new Set();
for (const i of issues) {
  const old = i.sources.map((s) => priorNum.get(s)).find((n) => n && !taken.has(n));
  i.number = old || 0;
  if (old) taken.add(old);
}
for (const i of issues) if (!i.number) i.number = next++;
issues.sort((a, b) => RANK.indexOf(a.priority) - RANK.indexOf(b.priority) || a.number - b.number);

// Related links and same-file notes, by number.
const numOf = new Map();
for (const i of issues) for (const s of i.sources) numOf.set(s, i.number);
const rel = new Map(issues.map((i) => [i.number, new Set()]));
for (const ids of related) {
  const nums = [...new Set(ids.map((id) => numOf.get(id)).filter(Boolean))];
  for (const a of nums) for (const b of nums) if (a !== b) rel.get(a).add(b);
}
const byFile = new Map();
for (const i of issues) for (const f of i.files) (byFile.get(f) || byFile.set(f, []).get(f)).push(i.number);
for (const i of issues) {
  i.related = [...rel.get(i.number)].sort((a, b) => a - b).slice(0, 12);
  const same = new Set();
  for (const f of i.files) for (const n of byFile.get(f)) if (n !== i.number && !rel.get(i.number).has(n)) same.add(n);
  i.sameFiles = [...same].sort((a, b) => a - b).slice(0, 12);
}

// Flows checked by code trace only.
const flows = [];
for (const f of fs.readdirSync(A("findings-raw")).filter((x) => /^WF\d\d-WF\.md$/.test(x)).sort()) {
  const text = fs.readFileSync(A("findings-raw/" + f), "utf8");
  const grab = (name) => {
    const m = new RegExp("^#{0,4}\\s*\\**" + name + "\\**:?\\s*$([\\s\\S]*?)(?=^#{1,4}\\s|^\\**(?:Flow map|Manual test steps)\\**:?\\s*$)", "im").exec(text);
    return m ? m[1].trim() : "";
  };
  const id = f.slice(0, 4);
  flows.push({ id, steps: grab("Manual test steps"), issues: issues.filter((i) => i.sources.some((s) => s.startsWith(id + "-"))).map((i) => i.number) });
}

const count = (k) => issues.reduce((m, i) => ((m[i[k]] = (m[i[k]] || 0) + 1), m), {});
fs.writeFileSync(A("findings.json"), JSON.stringify({ generated: process.argv[3] || "", issues, flows }, null, 1));

const md = [];
md.push("FF Beacon audit findings", "", "Source of truth for the audit. Issue numbers are permanent.", `Generated ${process.argv[3] || ""}. ${issues.length} issues after merging duplicates from ${all.length} raw findings.`, "");
md.push("Counts by priority", ...RANK.map((r) => `- ${r}: ${count("priority")[r] || 0}`), "");
md.push("Counts by category", ...Object.entries(count("category")).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`), "");
for (const r of RANK) {
  md.push(`## ${r}`, "");
  for (const i of issues.filter((x) => x.priority === r)) {
    md.push(`### #${i.number} ${i.title}`);
    md.push(`- Category: ${i.category}`, `- Priority: ${i.priority}`, `- Status: ${i.verification}`, `- What is wrong: ${i.what}`, `- Where: ${i.where}`);
    if (i.before !== undefined) md.push(`- Before: "${i.before}"`, `- After: "${i.after || ""}"`);
    md.push(`- Evidence: ${i.evidence}`, `- How checked: ${i.checked}`, `- Proposed fix: ${i.fix}`, `- What the fix could break: ${i.risk}`, `- Needs a database change the owner runs: ${i.dbChange ? "yes" : "no"}`, `- Effort: ${i.effort}`, `- Confidence: ${i.confidence}`);
    for (const n of i.verifierNotes) md.push(`- ${n}`);
    if (i.related.length) md.push(`- Related, fix together or in order: ${i.related.map((n) => "#" + n).join(", ")}`);
    if (i.sameFiles.length) md.push(`- Touches the same files as: ${i.sameFiles.map((n) => "#" + n).join(", ")}`);
    md.push(`- Reviewer ids: ${i.sources.join(", ")}`, "");
  }
}
fs.writeFileSync(A("FINDINGS.md"), md.join("\n"));
console.log(JSON.stringify({ issues: issues.length, priority: count("priority"), category: count("category"), needsInput: issues.filter((i) => i.needsInput).length, flows: flows.map((f) => `${f.id}:${f.steps.length}c/${f.issues.length}i`) }));
