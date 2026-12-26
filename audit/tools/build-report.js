// Phase 4: builds the self-contained audit/report.html from audit/findings.json.
const fs = require("fs");
const path = require("path");
const repo = process.argv[2];
const data = JSON.parse(fs.readFileSync(path.join(repo, "audit/findings.json"), "utf8"));
const RANK = ["Critical", "High", "Medium", "Low", "Suggestion"];
const strip = (s) => String(s || "").replace(/C:[\\/]+Users[\\/]+[^\\/]+[\\/]+OneDrive[\\/]+Desktop[\\/]+ffbeacon[\\/]*/gi, "").replace(/\\/g, "/");
const esc = (s) => strip(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const issues = data.issues;
const nums = new Set(issues.map((i) => i.number));
const cats = [...new Set(issues.map((i) => i.category))].sort();
const count = (f) => issues.filter(f).length;

const FLOW_NAMES = {
  WF01: "Buying a Plus membership", WF02: "Plus membership after purchase: renewal, failed payment, cancel, resume, card update",
  WF03: "Checking out an order for products", WF04: "The Stripe orders webhook", WF05: "Admin order management and customer file downloads",
  WF06: "Donations", WF07: "Sign up, sign in, password reset and account changes", WF08: "League import, sync and removal",
  WF09: "Games: rounds, answers and leaderboards", WF10: "Visitor submissions: guide feedback, BEAM questions, error reports",
  WF11: "Member items: bookmarks, draft trackers, ranking boards, saved trades, Game Plan choices", WF12: "Beacon Brief publishing",
  WF13: "League relay and Discord posts", WF14: "Admin saves outside orders",
};

const link = (n) => (nums.has(n) ? `<a href="#issue-${n}" class="jump">#${n}</a>` : `#${n}`);
const row = (label, value) => (value ? `<dt>${label}</dt><dd>${value}</dd>` : "");

const card = (i) => {
  const n = i.number;
  const opts = ["Approve", "Modify", "Skip", "Ask"]
    .map((o) => `<span class="opt"><input type="radio" name="d${n}" id="d${n}-${o.toLowerCase()}" value="${o}"><label for="d${n}-${o.toLowerCase()}">${o}</label></span>`)
    .join("");
  return `<article class="issue" id="issue-${n}" data-n="${n}" data-pri="${i.priority}" data-cat="${esc(i.category)}" data-needs="${i.needsInput ? 1 : 0}">
<h3 tabindex="-1">#${n} ${esc(i.title)}</h3>
<p class="meta"><span class="tag pri-${i.priority.toLowerCase()}">Priority: ${i.priority}</span> <span class="tag">Category: ${esc(i.category)}</span> <span class="tag">Effort: ${esc(i.effort)}</span> <span class="tag${i.needsInput ? " needs" : ""}">${esc(i.verification)}</span></p>
<dl>
${row("What is wrong", esc(i.what))}
${row("Where it is", `<span class="mono">${esc(i.where)}</span>`)}
${i.before !== undefined ? row("Text now", `<q class="copy">${esc(i.before)}</q>`) + row("Proposed text", `<q class="copy">${esc(i.after)}</q>`) : ""}
${row("How it was checked", esc(i.checked) + (i.evidence ? ". Evidence: " + esc(i.evidence) : ""))}
${row("Proposed fix", esc(i.fix))}
${row("Risk of the fix", esc(i.risk))}
${row("Database change", i.dbChange ? "Yes. This fix needs a change to the live database, which would be prepared as a script for you to review and run yourself." : "")}
${row("Verifier notes", i.verifierNotes.length ? i.verifierNotes.map(esc).join(" ") : "")}
${row("Related issues, fix together or in order", i.related.map(link).join(", "))}
${row("Touches the same files as", i.sameFiles.map(link).join(", "))}
</dl>
<fieldset class="decide"><legend>Decision for issue #${n}</legend>${opts}</fieldset>
<p class="notes"><label for="n${n}">Notes for issue #${n}</label><textarea id="n${n}" rows="2"></textarea></p>
</article>`;
};

const mdToHtml = (text) => {
  const out = [];
  let list = false;
  for (const raw of strip(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(?:[-*]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) {
      if (!list) out.push("<ul>");
      list = true;
      out.push(`<li>${esc(m[1]).replace(/`/g, "")}</li>`);
    } else {
      if (list) out.push("</ul>");
      list = false;
      out.push(`<p>${esc(line).replace(/`/g, "")}</p>`);
    }
  }
  if (list) out.push("</ul>");
  return out.join("\n");
};

const top = (n, why) => {
  const i = issues.find((x) => x.number === n);
  return i ? `<li><strong>${link(n)} ${esc(i.title)}.</strong> ${why}</li>` : "";
};

const priRows = RANK.map((r) => `<tr><th scope="row">${r}</th><td>${count((i) => i.priority === r)}</td></tr>`).join("");
const catRows = cats.map((c) => `<tr><th scope="row">${esc(c)}</th>${RANK.map((r) => `<td>${count((i) => i.category === c && i.priority === r)}</td>`).join("")}<td>${count((i) => i.category === c)}</td></tr>`).join("");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FF Beacon audit report</title>
<meta name="claude:search" content="Audit report for the FF Beacon site listing numbered issues by priority and category. The reader filters the list, marks each issue Approve, Modify, Skip or Ask, adds notes, applies bulk decisions, and exports the decisions as plain text. A plain single column page built for screen reader and keyboard use.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700&family=Martian+Mono:wght@400&family=Schibsted+Grotesk:wght@400;600&display=swap">
<style>
/* Layout idea: one reading column, rules between sections in place of cards, square corners, works at 400 percent zoom. */
:root {
  --ground: #EDEEE9; --ink: #111312; --field: #FFFFFF; --rule: #111312; --soft: #55584F;
  --violet: #5A1EF5; --on-violet: #FFFFFF; --lamp: #EEF23B; --flare: #B92D14; --focus: #5A1EF5;
  --display: "Big Shoulders Display", "Arial Narrow", Impact, sans-serif;
  --body: "Schibsted Grotesk", system-ui, "Segoe UI", Arial, sans-serif;
  --mono: "Martian Mono", Consolas, "Courier New", monospace;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { --ground: #121019; --ink: #EDEEE9; --field: #1D1A28; --rule: #EDEEE9; --soft: #B9BBB2; --focus: #EEF23B; --flare: #FF8A73; color-scheme: dark; }
}
:root[data-theme="dark"] { --ground: #121019; --ink: #EDEEE9; --field: #1D1A28; --rule: #EDEEE9; --soft: #B9BBB2; --focus: #EEF23B; --flare: #FF8A73; color-scheme: dark; }
* { box-sizing: border-box; border-radius: 0; }
body { margin: 0; background: var(--ground); color: var(--ink); font-family: var(--body); font-size: 1.0625rem; line-height: 1.55; }
main, header.top { max-width: 46rem; margin: 0 auto; padding: 0 1rem; }
h1, h2 { font-family: var(--display); line-height: 1.1; text-wrap: balance; text-transform: uppercase; letter-spacing: 0.01em; }
h1 { font-size: 2.6rem; margin: 2rem 0 0.5rem; }
h2 { font-size: 1.9rem; margin: 3rem 0 0.75rem; padding-top: 1rem; border-top: 3px solid var(--rule); }
h3 { font-size: 1.2rem; line-height: 1.3; margin: 0 0 0.5rem; text-wrap: balance; }
a { color: var(--ink); text-decoration: underline; text-underline-offset: 0.15em; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
h3:focus { outline: 3px solid var(--focus); outline-offset: 2px; }
.skip { position: absolute; left: -999rem; } .skip:focus { position: static; display: inline-block; margin: 0.5rem 1rem; padding: 0.5rem; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
.scroll { overflow-x: auto; }
th, td { text-align: left; padding: 0.4rem 0.6rem 0.4rem 0; border-bottom: 1px solid var(--rule); vertical-align: top; }
td { font-family: var(--mono); font-size: 0.9rem; }
.controls { display: grid; gap: 0.9rem; }
.controls label, .notes label { display: block; font-weight: 600; margin-bottom: 0.2rem; }
select, input[type="search"], textarea { width: 100%; min-height: 2.75rem; padding: 0.5rem; font: inherit; color: var(--ink); background: var(--field); border: 2px solid var(--rule); }
.check { display: flex; gap: 0.6rem; align-items: center; min-height: 2.75rem; }
.check input, .opt input { width: 1.4rem; height: 1.4rem; flex: none; accent-color: var(--violet); }
.check label { margin: 0; font-weight: 400; }
button { min-height: 2.75rem; padding: 0.5rem 1rem; font: inherit; font-weight: 600; color: var(--on-violet); background: var(--violet); border: 2px solid var(--rule); cursor: pointer; }
button.plain { color: var(--ink); background: transparent; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.status { font-weight: 600; padding: 0.6rem 0; }
.issue { padding: 1.5rem 0; border-top: 1px solid var(--rule); }
.issue[hidden] { display: none; }
.meta { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0 0 0.75rem; }
.tag { border: 1px solid var(--rule); padding: 0.1rem 0.5rem; font-size: 0.9rem; }
.tag.pri-critical, .tag.pri-high { border-width: 3px; font-weight: 600; }
.tag.needs { background: var(--lamp); color: #111312; font-weight: 600; }
dl { margin: 0; } dt { font-weight: 600; margin-top: 0.6rem; } dd { margin: 0; overflow-wrap: anywhere; }
.mono { font-family: var(--mono); font-size: 0.85rem; }
q.copy { font-family: var(--mono); font-size: 0.9rem; }
fieldset { border: 2px solid var(--rule); margin: 1rem 0 0.5rem; padding: 0.5rem 0.75rem; }
legend { font-weight: 600; padding: 0 0.4rem; }
.decide { display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; }
.opt { display: inline-flex; gap: 0.5rem; align-items: center; min-height: 2.75rem; }
#export-out { min-height: 12rem; font-family: var(--mono); font-size: 0.9rem; }
li { margin-bottom: 0.4rem; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
</style>
</head>
<body>
<a class="skip" href="#issues-heading">Skip to the issue list</a>
<header class="top">
<h1>FF Beacon audit report</h1>
<p>Generated ${esc(data.generated)}. Nothing on the site has been changed. Read the summary, mark each issue with a decision, then use Export decisions at the end and paste the text back to Claude.</p>
</header>
<main>

<h2 id="summary">Summary</h2>
<p>The audit found <strong>${issues.length} issues</strong> after merging duplicates. None is Critical. ${count((i) => i.priority === "High")} are High. ${count((i) => i.needsInput)} need your input because a verifier could not settle them from the code alone.</p>
<p>Every issue was checked by at least one independent reviewer whose job was to disprove it. Issues about money, sign-in and the database were checked by two.</p>
<h3>Issues by priority</h3>
<div class="scroll"><table><thead><tr><th scope="col">Priority</th><th scope="col">Issues</th></tr></thead><tbody>${priRows}</tbody></table></div>
<h3 style="margin-top:1.5rem">Issues by category and priority</h3>
<div class="scroll"><table><thead><tr><th scope="col">Category</th>${RANK.map((r) => `<th scope="col">${r}</th>`).join("")}<th scope="col">Total</th></tr></thead><tbody>${catRows}</tbody></table></div>

<h2 id="top-five">The five things that matter most</h2>
<ol>
${top(5, "This one has a deadline. The regular season is about to end, and when it does the record of past projections starts being overwritten. Issue " + link(22) + " is the same danger from the nightly job. Fix both before the season ends.")}
${top(31, "The framework the site runs on is missing security updates. One of the known holes lets someone stall the site.")}
${top(11, "League chat text that came from Sleeper may be readable by anyone who knows how to ask the database. It should be private.")}
${top(32, "A customer in this state cannot pay, switch payment method or cancel, and has to contact you.")}
${top(34, "People who open a sign-in or confirmation email on a different device or browser than the one they started on cannot get in.")}
</ol>
<p>Also worth an early look: BEAM gives wrong numbers and directions in spoken answers (${[23, 24, 25, 26].map(link).join(", ")}), and several league pages can lose or misstate scores (${[1, 10, 12, 13].map(link).join(", ")}).</p>

<h2 id="not-covered">What this report does not cover yet</h2>
<ul>
<li>The browser passes have not run: accessibility tested with keyboard and screen reader in the browser, the visual pass at six screen widths, the live tests you approved on your own account, and the signed-out check. Auto mode blocked the launch and it is waiting for your permission. Those findings will arrive as a second batch with new issue numbers.</li>
<li>Because the visual pass has not run, this report has no screenshots.</li>
<li>Accessibility and visual problems that reviewers noticed while reading code are included under other categories, but that is not a substitute for the browser passes.</li>
<li>One generated test snapshot file in the League Pulse tool was too large to read in full. It is test data, not site code.</li>
<li>The orchestrator spot-checked two High issues by hand (${link(24)} and ${link(11)}); both held up. The rest rely on the independent verifiers.</li>
</ul>

<h2 id="how">How to use this report</h2>
<ul>
<li>Each issue is a heading at level 3 that starts with its number. Jump between issues with your screen reader's heading key.</li>
<li>Under each issue is a group of four choices. Approve means fix it as proposed. Modify means fix it differently, and you say how in the notes box. Skip means leave it. Ask means you have a question, which goes in the notes box.</li>
<li>The list opens showing High priority only. Change the filters to see the rest.</li>
<li>Bulk decisions set one choice on every issue in a category and priority at once. Microcopy has ${count((i) => i.category === "Microcopy")} wording changes, so bulk is the practical way through those.</li>
<li>Your choices are kept in this browser while you work, where the browser allows it. Export often if you are working over several sittings.</li>
</ul>

<h2 id="filters-heading">Filters</h2>
<div class="controls">
<div><label for="f-pri">Priority</label><select id="f-pri"><option value="">All priorities</option>${RANK.map((r) => `<option${r === "High" ? " selected" : ""}>${r}</option>`).join("")}</select></div>
<div><label for="f-cat">Category</label><select id="f-cat"><option value="">All categories</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
<div><label for="f-text">Search titles and descriptions</label><input type="search" id="f-text" autocomplete="off"></div>
<div class="check"><input type="checkbox" id="f-needs"><label for="f-needs">Only issues that need my input</label></div>
<div class="check"><input type="checkbox" id="f-undecided"><label for="f-undecided">Only issues I have not decided yet</label></div>
<p class="status" id="f-status" role="status" aria-live="polite"></p>
</div>

<h2 id="bulk-heading">Bulk decisions</h2>
<form id="bulk" class="controls">
<fieldset><legend>Set one decision on many issues</legend>
<div class="controls">
<div><label for="b-cat">Category</label><select id="b-cat"><option value="">All categories</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
<div><label for="b-pri">Priority</label><select id="b-pri"><option value="">All priorities</option>${RANK.map((r) => `<option>${r}</option>`).join("")}</select></div>
<div><label for="b-dec">Decision to set</label><select id="b-dec"><option>Approve</option><option>Skip</option><option>Ask</option><option>Modify</option><option value="">Clear the decision</option></select></div>
<div class="check"><input type="checkbox" id="b-keep" checked><label for="b-keep">Leave issues I already decided as they are</label></div>
<div class="buttons"><button type="submit">Apply to matching issues</button><button type="button" class="plain" id="b-undo">Undo the last bulk change</button></div>
<p class="status" id="b-status" role="status" aria-live="polite"></p>
</div>
</fieldset>
</form>

<h2 id="issues-heading" tabindex="-1">Issues</h2>
<div id="issues">
${issues.map(card).join("\n")}
</div>

<h2 id="not-tested">Not tested live</h2>
<p>These flows write data, charge money or send something to other people, so nobody ran them. Each was followed end to end through the code by one reviewer and checked by two verifiers. The steps under each flow are what you could do by hand to test it, and what each step would write or send.</p>
${data.flows.map((f) => `<section><h3>${esc(FLOW_NAMES[f.id] || f.id)}</h3>
<p>Issues found in this flow: ${f.issues.length ? f.issues.slice().sort((a, b) => a - b).map(link).join(", ") : "none"}.</p>
<h4>Steps to test by hand</h4>
${f.steps ? mdToHtml(f.steps) : "<p>The reviewer did not list manual steps for this flow.</p>"}
</section>`).join("\n")}
<section><h3>Browser checks that have not run</h3>
<ul>
<li>Keyboard and screen reader testing of every page in the browser.</li>
<li>Layout at 360, 390, 768, 1024, 1440 and 1920 pixels wide in both editions.</li>
<li>The approved live tests on your account: bookmarks, draft tracker, ranking board, value source and format, saved trade, Game Plan choice, one BEAM question, your Manager Pulse report, one On The Clock draft, and your orders and membership pages.</li>
<li>What signed-out visitors see.</li>
</ul></section>

<h2 id="export-heading">Export decisions</h2>
<p>This puts your decisions into the box below as plain text keyed by issue number. Copy it and paste it back to Claude.</p>
<div class="buttons"><button type="button" id="x-make">Export decisions</button><button type="button" class="plain" id="x-copy">Copy the text</button></div>
<p class="status" id="x-status" role="status" aria-live="polite"></p>
<p class="notes"><label for="export-out">Your decisions as text</label><textarea id="export-out" readonly rows="12"></textarea></p>

</main>
<script>
(function () {
  var KEY = "ffb-audit-decisions-v1";
  var state = {};
  var cards = Array.prototype.slice.call(document.querySelectorAll(".issue"));
  var byN = {};
  cards.forEach(function (c) { byN[c.dataset.n] = c; c._text = c.textContent.toLowerCase(); });
  var $ = function (id) { return document.getElementById(id); };
  var lastBulk = null;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function paint(n) {
    var s = state[n] || {};
    ["approve", "modify", "skip", "ask"].forEach(function (o) {
      var r = $("d" + n + "-" + o);
      if (r) r.checked = (s.d || "").toLowerCase() === o;
    });
    var t = $("n" + n);
    if (t && t.value !== (s.note || "")) t.value = s.note || "";
  }
  function set(n, d, note) {
    var s = state[n] || {};
    if (d !== undefined) s.d = d;
    if (note !== undefined) s.note = note;
    if (!s.d && !s.note) delete state[n]; else state[n] = s;
  }
  function start(saved) {
    var fromHot = saved && saved.state;
    if (fromHot) state = fromHot;
    else { try { state = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { state = {}; } }
    Object.keys(state).forEach(paint);
    filter();
  }

  function filter() {
    var pri = $("f-pri").value, cat = $("f-cat").value, text = $("f-text").value.trim().toLowerCase();
    var needs = $("f-needs").checked, und = $("f-undecided").checked, shown = 0;
    cards.forEach(function (c) {
      var ok = (!pri || c.dataset.pri === pri) && (!cat || c.dataset.cat === cat) && (!needs || c.dataset.needs === "1") &&
        (!und || !(state[c.dataset.n] && state[c.dataset.n].d)) && (!text || c._text.indexOf(text) !== -1);
      c.hidden = !ok;
      if (ok) shown++;
    });
    $("f-status").textContent = "Showing " + shown + " of " + cards.length + " issues.";
  }
  ["f-pri", "f-cat", "f-needs", "f-undecided"].forEach(function (id) { $(id).addEventListener("change", filter); });
  var timer;
  $("f-text").addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(filter, 250); });

  $("issues").addEventListener("change", function (e) {
    var c = e.target.closest(".issue");
    if (!c) return;
    if (e.target.type === "radio") set(c.dataset.n, e.target.value);
    else if (e.target.tagName === "TEXTAREA") set(c.dataset.n, undefined, e.target.value);
    save();
  });
  $("issues").addEventListener("input", function (e) {
    if (e.target.tagName !== "TEXTAREA") return;
    var c = e.target.closest(".issue");
    set(c.dataset.n, undefined, e.target.value);
    save();
  });

  document.addEventListener("click", function (e) {
    var a = e.target.closest("a.jump");
    if (!a) return;
    var target = document.querySelector(a.getAttribute("href"));
    if (!target) return;
    e.preventDefault();
    target.hidden = false;
    var h = target.querySelector("h3");
    h.focus();
    h.scrollIntoView();
  });

  $("bulk").addEventListener("submit", function (e) {
    e.preventDefault();
    var cat = $("b-cat").value, pri = $("b-pri").value, d = $("b-dec").value, keep = $("b-keep").checked;
    var before = {}, n = 0;
    cards.forEach(function (c) {
      if ((cat && c.dataset.cat !== cat) || (pri && c.dataset.pri !== pri)) return;
      var cur = state[c.dataset.n];
      if (keep && cur && cur.d) return;
      before[c.dataset.n] = cur ? { d: cur.d, note: cur.note } : null;
      set(c.dataset.n, d);
      paint(c.dataset.n);
      n++;
    });
    lastBulk = before;
    save();
    filter();
    $("b-status").textContent = (d ? "Set " + d + " on " : "Cleared the decision on ") + n + " issues" + (cat ? " in " + cat : "") + (pri ? " at " + pri + " priority" : "") + ".";
  });
  $("b-undo").addEventListener("click", function () {
    if (!lastBulk) { $("b-status").textContent = "There is no bulk change to undo."; return; }
    var n = 0;
    Object.keys(lastBulk).forEach(function (k) {
      if (lastBulk[k]) state[k] = lastBulk[k]; else delete state[k];
      paint(k);
      n++;
    });
    lastBulk = null;
    save();
    filter();
    $("b-status").textContent = "Undid the last bulk change on " + n + " issues.";
  });

  function exportText() {
    var groups = { Approve: [], Modify: [], Skip: [], Ask: [] }, notes = [], total = 0;
    Object.keys(state).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
      var s = state[n];
      if (s.d && groups[s.d]) { groups[s.d].push(n); total++; }
      if (s.note && s.note.trim()) notes.push("#" + n + (s.d ? " (" + s.d + ")" : "") + ": " + s.note.trim().replace(/\\s+/g, " "));
    });
    var lines = ["FF Beacon audit decisions", "Decided: " + total + " of " + cards.length + " issues. Undecided issues are left alone.", ""];
    Object.keys(groups).forEach(function (g) { lines.push(g.toUpperCase() + " (" + groups[g].length + "): " + (groups[g].length ? groups[g].map(function (n) { return "#" + n; }).join(", ") : "none")); });
    lines.push("", "NOTES:");
    lines = lines.concat(notes.length ? notes : ["none"]);
    return { text: lines.join("\\n"), total: total };
  }
  $("x-make").addEventListener("click", function () {
    var r = exportText();
    $("export-out").value = r.text;
    $("x-status").textContent = "Exported " + r.total + " decisions into the text box below.";
    $("export-out").focus();
    $("export-out").select();
  });
  $("x-copy").addEventListener("click", function () {
    if (!$("export-out").value) $("export-out").value = exportText().text;
    var done = function (ok) { $("x-status").textContent = ok ? "Copied to the clipboard." : "Could not copy by itself. The text is selected in the box: press Control C to copy it."; };
    $("export-out").focus();
    $("export-out").select();
    try { navigator.clipboard.writeText($("export-out").value).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  });

  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(function () { return { state: state }; });
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(repo, "audit/report.html"), html);
const bad = html.match(/[^\x00-\x7F]/g);
console.log(JSON.stringify({ bytes: html.length, issues: issues.length, nonAscii: bad ? [...new Set(bad)].slice(0, 20) : 0, topFiveFound: [5, 22, 31, 11, 32, 34].map((n) => nums.has(n)) }));
