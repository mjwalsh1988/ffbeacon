// Reads every raw finding and verifier verdict and writes one JSON file plus counts.
// Read-only on the audit inputs; writes audit/recon/all-findings.json.
const fs = require("fs");
const path = require("path");
const repo = process.argv[2];
const rawDir = path.join(repo, "audit/findings-raw");
const verDir = path.join(repo, "audit/verify");

function blocks(text) {
  const out = [];
  const parts = text.split(/^###\s+/m).slice(1);
  for (const p of parts) {
    const lines = p.split(/\r?\n/);
    const id = lines[0].trim().replace(/[`*]/g, "");
    const fields = {};
    let key = null;
    for (const line of lines.slice(1)) {
      const m = /^- ([A-Za-z][A-Za-z ]{1,40}):\s?(.*)$/.exec(line);
      if (m) {
        key = m[1].trim().toLowerCase();
        fields[key] = m[2];
      } else if (/^## /.test(line) || /^(Not checked|Not tested live|Outside my piece|Flagged for SEO|Left alone)/i.test(line)) {
        key = null;
      } else if (key && line.trim()) {
        fields[key] += "\n" + line.trim();
      }
    }
    out.push({ id, fields });
  }
  return out;
}

const findings = [];
const badIds = [];
for (const f of fs.readdirSync(rawDir).filter((x) => x.endsWith(".md")).sort()) {
  const text = fs.readFileSync(path.join(rawDir, f), "utf8");
  for (const b of blocks(text)) {
    if (!b.fields.title && !b.fields["what is wrong"]) {
      badIds.push(`${f}:${b.id}`);
      continue;
    }
    findings.push({ id: b.id, file: f, ...b.fields, verdicts: [] });
  }
}
const byId = new Map(findings.map((x) => [x.id, x]));
let orphanVerdicts = 0;
for (const f of fs.readdirSync(verDir).filter((x) => x.endsWith(".md")).sort()) {
  const text = fs.readFileSync(path.join(verDir, f), "utf8");
  for (const b of blocks(text)) {
    const target = byId.get(b.id);
    if (!target) {
      orphanVerdicts++;
      continue;
    }
    const v = (b.fields.verdict || "").toUpperCase();
    target.verdicts.push({
      by: f.replace(".md", ""),
      verdict: v.includes("REFUT") ? "REFUTED" : v.includes("NEEDS") ? "NEEDS OWNER INPUT" : v.includes("CONFIRM") ? "CONFIRMED" : "UNKNOWN",
      severity: b.fields["severity after review"] || "",
      location: b.fields["location correct"] || "",
      reason: b.fields.reason || "",
      fix: b.fields["fix check"] || "",
      dup: b.fields["duplicate of"] || "",
    });
  }
}
const tally = {};
const bump = (k) => (tally[k] = (tally[k] || 0) + 1);
for (const x of findings) {
  const vs = x.verdicts.map((v) => v.verdict);
  x.status =
    vs.length === 0 ? "UNVERIFIED"
    : vs.every((v) => v === "REFUTED") ? "REFUTED"
    : vs.every((v) => v === "CONFIRMED") ? "CONFIRMED"
    : vs.includes("REFUTED") ? "SPLIT"
    : "NEEDS OWNER INPUT";
  bump("status " + x.status);
  bump("category " + (x.category || "none").split(/[,(]/)[0].trim());
}
fs.writeFileSync(path.join(repo, "audit/recon/all-findings.json"), JSON.stringify(findings, null, 1));
console.log(JSON.stringify({ total: findings.length, badIds: badIds.length, badSample: badIds.slice(0, 8), orphanVerdicts, tally }, null, 1));
