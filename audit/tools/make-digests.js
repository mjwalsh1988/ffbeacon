// Groups parsed findings for the duplicate-merge step and writes one short digest per group.
const fs = require("fs");
const path = require("path");
const repo = process.argv[2];
const all = JSON.parse(fs.readFileSync(path.join(repo, "audit/recon/all-findings.json"), "utf8"));

const WF = { WF01: "Z03", WF02: "Z03", WF03: "Z03", WF04: "Z03", WF05: "Z03", WF06: "Z03", WF07: "Z01", WF08: "Z04", WF09: "Z13", WF10: "Z12", WF11: "Z02", WF12: "Z12", WF13: "Z04", WF14: "Z01" };
const RANK = ["Critical", "High", "Medium", "Low", "Suggestion"];
const sev = (s) => RANK.find((r) => new RegExp("^\\W*" + r, "i").test((s || "").trim())) || null;

const groups = {};
const sevTally = {};
for (const x of all) {
  const pre = x.id.split("-")[0];
  x.group = /^Z\d\d$/.test(pre) ? pre : WF[pre] || (pre === "COPY" ? x.id.slice(0, 7) : "DESK");
  const own = sev(x.severity);
  const reviewed = x.verdicts.map((v) => sev(v.severity)).filter(Boolean);
  // Where verifiers set a severity, take the most serious one they gave; otherwise the reviewer's.
  const pick = reviewed.length ? reviewed.sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0] : own || "Low";
  x.finalSeverity = pick;
  if (x.status !== "REFUTED") sevTally[pick] = (sevTally[pick] || 0) + 1;
  (groups[x.group] = groups[x.group] || []).push(x);
}
const dir = path.join(repo, "audit/recon/digests");
fs.mkdirSync(dir, { recursive: true });
const one = (s) => (s || "").replace(/\s+/g, " ").trim();
const sizes = {};
for (const [g, list] of Object.entries(groups)) {
  const live = list.filter((x) => x.status !== "REFUTED");
  sizes[g] = live.length;
  const body = live
    .map((x) => `${x.id} | ${x.finalSeverity} | ${one(x.category)} | ${one(x.title)} | ${one(x.location).slice(0, 160)} | ${one(x["what is wrong"]).slice(0, 220)}`)
    .join("\n");
  fs.writeFileSync(path.join(dir, `${g}.txt`), body + "\n");
}
fs.writeFileSync(path.join(repo, "audit/recon/all-findings.json"), JSON.stringify(all, null, 1));
console.log(JSON.stringify({ sizes, sevTally }));
