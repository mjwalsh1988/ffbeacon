"use client";

import { useRef, useState, useTransition } from "react";
import { Trash2, Plus, Pencil, Play } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { answerOr, LOST_CHECK, LOST_CREATE, LOST_SAVE } from "@/lib/lost-connection";
import {
  upsertRegressionCase,
  deleteRegressionCase,
  runRegression,
  type RegressionCaseResult,
} from "../regression-actions";

export interface RegressionCaseView {
  id: string;
  label: string;
  formatSlug: string;
  inputJson: string;
  expectedVerdict: string;
  expectedMarginMin: string;
  expectedMarginMax: string;
  expectedTradeShape: string;
  expectedConfidence: string;
  adminNotes: string;
}

export interface RulesetChoice {
  id: string;
  version: number;
  status: string;
  isActive: boolean;
}

/** `opened` is made when the form is opened and kept through typing. */
type CaseForm = RegressionCaseView & { opened: symbol };

function emptyCase(): CaseForm {
  return {
    opened: Symbol(),
    id: "",
    label: "",
    formatSlug: "",
    inputJson:
      '{\n  "formatSlug": "dynasty-ppr-sflex",\n  "sides": {\n    "a": [{ "kind": "player", "playerId": "<uuid>" }],\n    "b": [{ "kind": "player", "playerId": "<uuid>" }]\n  }\n}',
    expectedVerdict: "",
    expectedMarginMin: "",
    expectedMarginMax: "",
    expectedTradeShape: "",
    expectedConfidence: "",
    adminNotes: "",
  };
}

const inputCls =
  "ss-field mt-1 w-full";
const labelCls = "block text-xs font-medium text-ink-subtle";

/** A run only reads, so it is safe to press again. */
const LOST_RUN = {
  ok: false as const,
  error: "The answer did not arrive. Check your connection and run it again.",
};

export function RegressionManager({
  cases,
  rulesets,
}: {
  cases: RegressionCaseView[];
  rulesets: RulesetChoice[];
}) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<CaseForm | null>(null);
  /** The form on screen now, read when a save answers. */
  const formNow = useRef(form);
  formNow.current = form;
  const [deleteTarget, setDeleteTarget] = useState<RegressionCaseView | null>(null);
  const [runAgainst, setRunAgainst] = useState("active");
  const [results, setResults] = useState<RegressionCaseResult[] | null>(null);

  const set = <K extends keyof RegressionCaseView>(k: K, v: RegressionCaseView[K]) =>
    setForm((p) => (p ? { ...p, [k]: v } : p));

  function save() {
    if (!form) return;
    setStatus("");
    const sent = form;
    startTransition(async () => {
      const res = await answerOr(
        () =>
          upsertRegressionCase({
            id: form.id || undefined,
            label: form.label,
            inputJson: form.inputJson,
            expectedVerdict: form.expectedVerdict,
            expectedMarginMin: form.expectedMarginMin,
            expectedMarginMax: form.expectedMarginMax,
            expectedTradeShape: form.expectedTradeShape,
            expectedConfidence: form.expectedConfidence,
            adminNotes: form.adminNotes,
          }),
        form.id ? LOST_SAVE : LOST_CREATE,
      );
      if (!res.ok) {
        setStatus(`Failed: ${res.error}`);
        return;
      }
      // Only the form that was sent closes: one opened or typed in while the
      // save ran is a new object and stays.
      const now = formNow.current;
      if (now === sent) setForm(null);
      if (now === sent || now?.opened !== sent.opened) {
        setStatus("Saved.");
        return;
      }
      // Typed in during the save. The form takes the new row's id, so the next
      // press updates that row and never adds a second one.
      const { id } = res;
      if (id) setForm((f) => (f?.opened === sent.opened ? { ...f, id } : f));
      setStatus("Saved. Your later changes are not saved yet.");
    });
  }

  function run() {
    setStatus("");
    setResults(null);
    startTransition(async () => {
      const res = await answerOr(
        () => runRegression(runAgainst === "active" ? undefined : runAgainst),
        LOST_RUN,
      );
      if (res.ok) {
        setResults(res.results);
        const failed = res.results.filter((r) => !r.ok).length;
        setStatus(`Ran ${res.results.length} case(s): ${failed} flagged.`);
      } else {
        setStatus(`Failed: ${res.error}`);
      }
    });
  }

  return (
    <div className="mt-8 space-y-10">
      <p aria-live="polite" className="text-sm text-ink-muted">
        {isPending ? "Working..." : status}
      </p>

      {/* Run */}
      <section aria-labelledby="run-heading">
        <h2 id="run-heading" className="ss-display text-[28px] sm:text-[32px]">
          Run regression
        </h2>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="run-against" className={labelCls}>
              Run against
            </label>
            <select id="run-against" value={runAgainst} onChange={(e) => setRunAgainst(e.target.value)} className={inputCls}>
              <option value="active">Active ruleset</option>
              {rulesets.map((r) => (
                <option key={r.id} value={r.id}>
                  v{r.version} ({r.status}){r.isActive ? " - active" : ""}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={run}
            disabled={isPending || cases.length === 0}
            className="ss-btn ss-btn-sm"
          >
            <Play aria-hidden="true" className="h-4 w-4" />
            Run {cases.length} case(s)
          </button>
        </div>

        {results && (
          <div className="mt-4 overflow-x-auto ss-scroll">
            <table className="ss-table w-full">
              <caption className="sr-only">Regression results</caption>
              <thead>
                <tr className="text-left text-ink-subtle">
                  <th>Case</th>
                  <th>Result</th>
                  <th>Verdict</th>
                  <th>Margin</th>
                  <th>Issues</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="text-ink">{r.label}</td>
                    <td>
                      <span className={r.ok ? "text-accent" : "text-signal-danger"}>
                        {r.ok ? "Pass" : "Flagged"}
                      </span>
                    </td>
                    <td className="text-ink-muted">{r.verdict}</td>
                    <td className="text-ink-muted">{r.marginPct != null ? `${r.marginPct}%` : "-"}</td>
                    <td className="text-ink-muted">
                      {r.issues.length ? (
                        <ul role="list" className="space-y-0.5">
                          {r.issues.map((i, idx) => (
                            <li key={idx}>{i}</li>
                          ))}
                        </ul>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cases */}
      <section aria-labelledby="cases-heading">
        <h2 id="cases-heading" className="ss-display text-[28px] sm:text-[32px]">
          Regression cases
        </h2>
        <ul role="list" className="mt-6">
          {cases.length === 0 ? (
            <li className="py-4 text-sm text-ink-subtle">
              No cases yet.
            </li>
          ) : (
            cases.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-4">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{c.label}</span>
                  <span className="block text-xs text-ink-subtle">
                    {c.formatSlug}, expect {c.expectedVerdict || "any"}
                    {c.expectedTradeShape ? `, ${c.expectedTradeShape}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => setForm({ ...c, opened: Symbol() })}
                    aria-label={`Edit case ${c.label}`}
                    className="flex h-11 w-11 items-center justify-center border border-line text-ink-muted hover:bg-wash hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
                  >
                    <Pencil aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    aria-label={`Delete case ${c.label}`}
                    className="flex h-11 w-11 items-center justify-center border border-line text-ink-muted hover:bg-wash hover:text-signal-danger focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </button>
                </span>
              </li>
            ))
          )}
        </ul>

        {form ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="mt-6"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="rc-label" className={labelCls}>Label (required)</label>
                <input id="rc-label" value={form.label} onChange={(e) => set("label", e.target.value)} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rc-json" className={labelCls}>
                  Trade JSON (formatSlug + sides; player ids are FF Beacon uuids)
                </label>
                <textarea
                  id="rc-json"
                  rows={8}
                  value={form.inputJson}
                  onChange={(e) => set("inputJson", e.target.value)}
                  className="ss-field mt-1 w-full font-mono leading-relaxed"
                />
              </div>
              <div>
                <label htmlFor="rc-verdict" className={labelCls}>Expected verdict</label>
                <select id="rc-verdict" value={form.expectedVerdict} onChange={(e) => set("expectedVerdict", e.target.value)} className={inputCls}>
                  <option value="">any</option>
                  <option value="a">Side A wins</option>
                  <option value="b">Side B wins</option>
                  <option value="neutral">neutral</option>
                </select>
              </div>
              <div>
                <label htmlFor="rc-conf" className={labelCls}>Expected confidence</label>
                <select id="rc-conf" value={form.expectedConfidence} onChange={(e) => set("expectedConfidence", e.target.value)} className={inputCls}>
                  <option value="">any</option>
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                </select>
              </div>
              <div>
                <label htmlFor="rc-min" className={labelCls}>Expected margin min (%)</label>
                <input id="rc-min" type="number" step="any" value={form.expectedMarginMin} onChange={(e) => set("expectedMarginMin", e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="rc-max" className={labelCls}>Expected margin max (%)</label>
                <input id="rc-max" type="number" step="any" value={form.expectedMarginMax} onChange={(e) => set("expectedMarginMax", e.target.value)} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rc-shape" className={labelCls}>Expected trade shape key (optional)</label>
                <input id="rc-shape" value={form.expectedTradeShape} onChange={(e) => set("expectedTradeShape", e.target.value)} placeholder="consolidation, stud_swap, ..." className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rc-notes" className={labelCls}>Admin notes</label>
                <input id="rc-notes" value={form.adminNotes} onChange={(e) => set("adminNotes", e.target.value)} className={inputCls} />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={isPending} className="ss-btn ss-btn-sm">
                {form.id ? "Save case" : "Add case"}
              </button>
              <button type="button" onClick={() => setForm(null)} className="ss-btn ss-btn-outline ss-btn-sm">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setForm(emptyCase())}
            className="ss-btn ss-btn-outline ss-btn-sm mt-4"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add a case
          </button>
        )}
      </section>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete this case?"
          description={`"${deleteTarget.label}" will be permanently removed.`}
          confirmLabel="Delete case"
          cancelLabel="Keep case"
          tone="danger"
          icon={Trash2}
          onConfirm={() => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            setStatus("");
            startTransition(async () => {
              const res = await answerOr(() => deleteRegressionCase(id), LOST_CHECK);
              setStatus(res.ok ? "Case deleted." : `Failed: ${res.error}`);
            });
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
