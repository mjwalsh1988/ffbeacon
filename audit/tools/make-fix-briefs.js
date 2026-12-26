// Builds the fix phase work files from audit/findings.json and the owner's
// decisions in audit/DECISIONS.txt.
//
//   audit/fix/issues/NNNN.md  one plain text brief per issue, decision first
//   audit/fix/index.json      one compact row per issue, for planning batches
//
// Run: node audit/tools/make-fix-briefs.js
// Safe to rerun. It never touches audit/fix/status.json, which records what
// has been built.

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const findings = JSON.parse(fs.readFileSync(path.join(root, "findings.json"), "utf8"));
const text = fs.readFileSync(path.join(root, "DECISIONS.txt"), "utf8");

const decisions = new Map();
for (const kind of ["APPROVE", "MODIFY", "SKIP", "ASK"]) {
  const m = text.match(new RegExp("^" + kind + " \\(\\d+\\): (.*)$", "m"));
  if (!m) throw new Error("No " + kind + " line in DECISIONS.txt");
  for (const n of m[1].match(/#\d+/g) || []) {
    const num = Number(n.slice(1));
    if (decisions.has(num)) throw new Error("Issue decided twice: " + num);
    decisions.set(num, kind);
  }
}

const notes = new Map();
const noteRe = /^#(\d+) \((Approve|Modify|Skip|Ask)\): (.*)$/gm;
let nm;
while ((nm = noteRe.exec(text))) {
  const num = Number(nm[1]);
  if ((decisions.get(num) || "").toLowerCase() !== nm[2].toLowerCase()) {
    throw new Error("Note and list disagree on issue " + num);
  }
  notes.set(num, nm[3].trim());
}

const outDir = path.join(root, "fix", "issues");
fs.mkdirSync(outDir, { recursive: true });

const index = [];
for (const issue of findings.issues) {
  const decision = decisions.get(issue.number);
  if (!decision) throw new Error("No decision for issue " + issue.number);
  const note = notes.get(issue.number) || "";
  const lines = [
    "Issue #" + issue.number + " (" + issue.priority + ", " + issue.category + ")",
    "Title: " + issue.title,
    "",
    "OWNER DECISION: " + decision,
    "OWNER NOTE: " + (note || "(none; apply the verifier's version of the fix)"),
    "",
    "What is wrong: " + issue.what,
    "",
    "Where: " + issue.where,
    "",
    "Evidence: " + issue.evidence,
    "",
    "How it was checked: " + issue.checked,
    "",
    "Proposed fix: " + issue.fix,
    "",
    "Risk: " + issue.risk,
    "",
    "Verifier notes (these override the proposed fix where they differ):",
    ...(issue.verifierNotes && issue.verifierNotes.length
      ? issue.verifierNotes.map((v) => "- " + v)
      : ["- (none)"]),
    "",
    "Verification: " + issue.verification,
    "Confidence: " + issue.confidence,
    "Database change: " + (issue.dbChange ? "yes" : "no"),
    "Effort: " + issue.effort,
    "Files: " + (issue.files || []).join(", "),
    "Related issues: " + (issue.related || []).map((n) => "#" + n).join(", "),
    "Issues in the same files: " + (issue.sameFiles || []).map((n) => "#" + n).join(", "),
    "",
  ];
  const name = String(issue.number).padStart(4, "0") + ".md";
  fs.writeFileSync(path.join(outDir, name), lines.join("\n"));
  index.push({
    number: issue.number,
    priority: issue.priority,
    category: issue.category,
    decision,
    note,
    title: issue.title,
    files: issue.files || [],
    dbChange: Boolean(issue.dbChange),
    effort: issue.effort,
    related: issue.related || [],
  });
}

if (decisions.size !== findings.issues.length) {
  throw new Error("Decisions " + decisions.size + " but issues " + findings.issues.length);
}

fs.writeFileSync(path.join(root, "fix", "index.json"), JSON.stringify(index, null, 1));

const count = (f) => index.filter(f).length;
console.log("issues", index.length);
for (const d of ["APPROVE", "MODIFY", "SKIP", "ASK"]) console.log(d, count((i) => i.decision === d));
for (const p of ["High", "Medium", "Low", "Suggestion"]) {
  console.log(p, "to build", count((i) => i.priority === p && i.decision !== "SKIP"));
}
