"use client";

import { useRef, useState, useTransition } from "react";
import { Trash2, Plus, Pencil } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST_CHECK, LOST_CREATE, LOST_SAVE } from "@/lib/lost-connection";
import {
  createDraftRuleset,
  saveRule,
  deleteRule,
  publishRuleset,
  rollbackRuleset,
} from "../actions";

export interface RulesetSummary {
  id: string;
  version: number;
  status: string;
  isActive: boolean;
  label: string | null;
  createdAt: string;
  ruleCount: number;
}

export interface RuleRow {
  id: string;
  sortOrder: number;
  scope: string;
  phase: string;
  condition: unknown;
  action: unknown;
  stackable: boolean;
  stackGroup: string | null;
  maxAdjustment: unknown;
  adminLabel: string;
  internalDescription: string | null;
  publicExplanationTemplate: string;
  enabled: boolean;
}

const ACTION_TYPES = [
  "multiply_pct",
  "add_points",
  "cap_value",
  "side_penalty_pct",
  "side_boost_pct",
  "assign_shape",
  "confidence_modifier",
  "trace_note",
] as const;

interface FormState {
  /** Made when the form is opened and kept through typing. */
  opened: symbol;
  ruleId: string | null;
  adminLabel: string;
  scope: string;
  phase: string;
  actionType: string;
  actionValue: string;
  positions: string;
  formats: string;
  player: boolean;
  pick: boolean;
  minValue: string;
  maxValue: string;
  tradeShape: string;
  stackable: boolean;
  stackGroup: string;
  maxAdjType: string;
  maxAdjValue: string;
  publicTemplate: string;
  sortOrder: string;
  enabled: boolean;
}

function emptyForm(): FormState {
  return {
    opened: Symbol(),
    ruleId: null,
    adminLabel: "",
    scope: "single_asset",
    phase: "post_format_calibration",
    actionType: "multiply_pct",
    actionValue: "0",
    positions: "",
    formats: "",
    player: false,
    pick: false,
    minValue: "",
    maxValue: "",
    tradeShape: "",
    stackable: false,
    stackGroup: "",
    maxAdjType: "none",
    maxAdjValue: "",
    publicTemplate: "",
    sortOrder: "0",
    enabled: true,
  };
}

function csv(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter((x) => x.length > 0);
}

function assembleRaw(f: FormState): unknown {
  const condition: Record<string, unknown> = {};
  if (csv(f.positions).length) condition.positions = csv(f.positions);
  if (csv(f.formats).length) condition.formats = csv(f.formats);
  const kinds = [f.player ? "player" : null, f.pick ? "pick" : null].filter(Boolean);
  if (kinds.length) condition.assetKinds = kinds;
  if (f.minValue !== "") condition.minValue = Number(f.minValue);
  if (f.maxValue !== "") condition.maxValue = Number(f.maxValue);
  if (csv(f.tradeShape).length) condition.tradeShape = csv(f.tradeShape);

  let action: Record<string, unknown>;
  if (f.actionType === "trace_note") action = { type: "trace_note" };
  else if (f.actionType === "assign_shape") action = { type: "assign_shape", value: f.actionValue };
  else action = { type: f.actionType, value: Number(f.actionValue) };

  const maxAdjustment =
    f.maxAdjType === "none" ? null : { type: f.maxAdjType, value: Number(f.maxAdjValue) };

  return {
    scope: f.scope,
    phase: f.phase,
    sortOrder: Number(f.sortOrder) || 0,
    condition,
    action,
    stackable: f.stackable,
    stackGroup: f.stackGroup || null,
    maxAdjustment,
    adminLabel: f.adminLabel,
    publicExplanationTemplate: f.publicTemplate,
    enabled: f.enabled,
  };
}

function ruleToForm(r: RuleRow): FormState {
  const cond = (r.condition ?? {}) as Record<string, unknown>;
  const act = (r.action ?? {}) as { type?: string; value?: unknown };
  const maxAdj = (r.maxAdjustment ?? null) as { type?: string; value?: number } | null;
  const kinds = Array.isArray(cond.assetKinds) ? (cond.assetKinds as string[]) : [];
  return {
    opened: Symbol(),
    ruleId: r.id,
    adminLabel: r.adminLabel,
    scope: r.scope,
    phase: r.phase,
    actionType: act.type ?? "multiply_pct",
    actionValue: act.value !== undefined ? String(act.value) : "",
    positions: Array.isArray(cond.positions) ? (cond.positions as string[]).join(", ") : "",
    formats: Array.isArray(cond.formats) ? (cond.formats as string[]).join(", ") : "",
    player: kinds.includes("player"),
    pick: kinds.includes("pick"),
    minValue: cond.minValue !== undefined ? String(cond.minValue) : "",
    maxValue: cond.maxValue !== undefined ? String(cond.maxValue) : "",
    tradeShape: Array.isArray(cond.tradeShape) ? (cond.tradeShape as string[]).join(", ") : "",
    stackable: r.stackable,
    stackGroup: r.stackGroup ?? "",
    maxAdjType: maxAdj?.type ?? "none",
    maxAdjValue: maxAdj?.value !== undefined ? String(maxAdj.value) : "",
    publicTemplate: r.publicExplanationTemplate,
    sortOrder: String(r.sortOrder),
    enabled: r.enabled,
  };
}

export function RulesManager({
  rulesets,
  draft,
  draftRules,
}: {
  rulesets: RulesetSummary[];
  draft: RulesetSummary | null;
  draftRules: RuleRow[];
}) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<string>("");
  const [form, setForm] = useState<FormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RuleRow | null>(null);
  const [newLabel, setNewLabel] = useState("");
  /** The form on screen now, read when a save answers. */
  const formNow = useRef(form);
  formNow.current = form;

  function run<R extends { ok: boolean; error?: string }>(
    fn: () => Promise<R>,
    okMsg: string,
    lost: { ok: false; error: string } = LOST_CHECK,
    /** May return a status to say in place of okMsg. */
    onOk?: (res: R) => string | void,
  ) {
    setStatus("");
    startTransition(async () => {
      const res = await answerOr(fn, lost);
      if (!res.ok) {
        setStatus(`Failed: ${res.error ?? "unknown error"}`);
        return;
      }
      setStatus(onOk?.(res as R) || okMsg);
    });
  }

  function submitForm() {
    if (!draft || !form) return;
    if (!form.adminLabel.trim()) {
      setStatus("Admin label is required.");
      return;
    }
    // The form closes only once the rule is saved, so a failure keeps the text.
    // Only the form that was sent closes: one opened or typed in while the save
    // ran is a new object and stays.
    const sent = form;
    const okMsg = sent.ruleId ? "Rule updated." : "Rule added.";
    run(
      () => saveRule(draft.id, sent.ruleId, assembleRaw(sent)),
      okMsg,
      sent.ruleId ? LOST_SAVE : LOST_CREATE,
      (res) => {
        const now = formNow.current;
        if (now === sent) {
          setForm(null);
          return;
        }
        if (now?.opened !== sent.opened) return;
        // Typed in during the save. The form takes the new row's id, so the
        // next press updates that row and never adds a second one.
        const id = res.ok ? res.id : undefined;
        if (id) setForm((f) => (f?.opened === sent.opened ? { ...f, ruleId: id } : f));
        return `${okMsg} Your later changes are not saved yet.`;
      },
    );
  }

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((prev) => (prev ? { ...prev, [k]: v } : prev));

  return (
    <div className="mt-8 space-y-10">
      <p aria-live="polite" className="text-sm text-ink-muted">
        {isPending ? "Working..." : status}
      </p>

      {/* Rulesets */}
      <section aria-labelledby="rulesets-heading">
        <h2 id="rulesets-heading" className="ss-display text-[28px] sm:text-[32px]">
          Rulesets
        </h2>
        <div className="mt-3 overflow-x-auto ss-scroll">
          <table className="ss-table w-full">
            <thead>
              <tr className="text-left text-ink-subtle">
                <th>Version</th>
                <th>Status</th>
                <th>Rules</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rulesets.map((rs) => (
                <tr key={rs.id}>
                  <td className="text-ink">
                    v{rs.version}
                    {rs.label ? <span className="ml-2 text-ink-subtle">{rs.label}</span> : null}
                  </td>
                  <td>
                    <span className="text-ink">{rs.status}</span>
                    {rs.isActive && (
                      <span className="ss-tag ml-2">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="text-ink-muted">{rs.ruleCount}</td>
                  <td className="text-ink-subtle">{formatEastern(rs.createdAt)}</td>
                  <td>
                    {rs.status === "draft" ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => run(() => publishRuleset(rs.id), `Published v${rs.version}.`)}
                        className="ss-btn ss-btn-outline ss-btn-sm"
                      >
                        Publish
                      </button>
                    ) : rs.status === "published" && !rs.isActive ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => run(() => rollbackRuleset(rs.id), `Activated v${rs.version}.`)}
                        className="ss-btn ss-btn-outline ss-btn-sm"
                      >
                        Activate
                      </button>
                    ) : (
                      <span className="text-xs text-ink-subtle">{rs.isActive ? "In use" : "-"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Create draft */}
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="new-ruleset-label" className="block text-xs font-medium text-ink-subtle">
              New draft label (optional)
            </label>
            <input
              id="new-ruleset-label"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="ss-field mt-1 w-64"
            />
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={() =>
              run(() => createDraftRuleset(newLabel, ""), "Draft ruleset created.", LOST_CREATE)
            }
            className="ss-btn ss-btn-sm"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Create draft
          </button>
        </div>
      </section>

      {/* Draft rules */}
      <section aria-labelledby="rules-heading">
        <h2 id="rules-heading" className="ss-display text-[28px] sm:text-[32px]">
          Rules in the draft
        </h2>
        {!draft ? (
          <p className="mt-2 text-sm text-ink-muted">Create a draft ruleset above to add rules.</p>
        ) : (
          <div className="mt-6 space-y-6">
            <ul role="list">
              {draftRules.length === 0 ? (
                <li className="py-4 text-sm text-ink-subtle">
                  No rules yet.
                </li>
              ) : (
                draftRules.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-3 border-b border-line-soft py-4"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">
                        {r.adminLabel}
                        {!r.enabled && <span className="ml-2 text-xs text-ink-subtle">(disabled)</span>}
                      </span>
                      <span className="block text-xs text-ink-subtle">
                        {r.scope}, {r.phase}, {(r.action as { type?: string }).type}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setForm(ruleToForm(r))}
                        aria-label={`Edit rule ${r.adminLabel}`}
                        className="flex h-11 w-11 items-center justify-center border border-line text-ink-muted hover:bg-wash hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        aria-label={`Delete rule ${r.adminLabel}`}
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
              <RuleForm form={form} set={set} onSubmit={submitForm} onCancel={() => setForm(null)} pending={isPending} />
            ) : (
              <button
                type="button"
                onClick={() => setForm(emptyForm())}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                Add a rule
              </button>
            )}
          </div>
        )}
      </section>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete this rule?"
          description={`"${deleteTarget.adminLabel}" will be permanently removed from the draft ruleset.`}
          confirmLabel="Delete rule"
          cancelLabel="Keep rule"
          tone="danger"
          icon={Trash2}
          onConfirm={() => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            run(() => deleteRule(id), "Rule deleted.");
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

function RuleForm({
  form,
  set,
  onSubmit,
  onCancel,
  pending,
}: {
  form: FormState;
  set: <K extends keyof FormState>(k: K, v: FormState[K]) => void;
  onSubmit: () => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const noValueAction = form.actionType === "trace_note";
  const textValueAction = form.actionType === "assign_shape";
  const inputCls =
    "ss-field mt-1 w-full";
  const labelCls = "block text-xs font-medium text-ink-subtle";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="f-label" className={labelCls}>
            Admin label (required)
          </label>
          <input id="f-label" value={form.adminLabel} onChange={(e) => set("adminLabel", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-scope" className={labelCls}>Scope</label>
          <select id="f-scope" value={form.scope} onChange={(e) => set("scope", e.target.value)} className={inputCls}>
            <option value="single_asset">single_asset</option>
            <option value="one_side">one_side</option>
            <option value="whole_trade">whole_trade</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-phase" className={labelCls}>Phase</label>
          <select id="f-phase" value={form.phase} onChange={(e) => set("phase", e.target.value)} className={inputCls}>
            <option value="post_format_calibration">post_format_calibration</option>
            <option value="post_aggregation_trade_shape">post_aggregation_trade_shape</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-action" className={labelCls}>Action</label>
          <select id="f-action" value={form.actionType} onChange={(e) => set("actionType", e.target.value)} className={inputCls}>
            {ACTION_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        {!noValueAction && (
          <div>
            <label htmlFor="f-actionval" className={labelCls}>
              Action value {textValueAction ? "(shape key)" : "(number)"}
            </label>
            <input
              id="f-actionval"
              type={textValueAction ? "text" : "number"}
              step="any"
              value={form.actionValue}
              onChange={(e) => set("actionValue", e.target.value)}
              className={inputCls}
            />
          </div>
        )}
        <div>
          <label htmlFor="f-positions" className={labelCls}>Positions (comma)</label>
          <input id="f-positions" value={form.positions} onChange={(e) => set("positions", e.target.value)} placeholder="QB, RB" className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-formats" className={labelCls}>Formats (comma of slugs)</label>
          <input id="f-formats" value={form.formats} onChange={(e) => set("formats", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-min" className={labelCls}>Min value</label>
          <input id="f-min" type="number" step="any" value={form.minValue} onChange={(e) => set("minValue", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-max" className={labelCls}>Max value</label>
          <input id="f-max" type="number" step="any" value={form.maxValue} onChange={(e) => set("maxValue", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-shape" className={labelCls}>Trade shape filter (comma)</label>
          <input id="f-shape" value={form.tradeShape} onChange={(e) => set("tradeShape", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-sort" className={labelCls}>Sort order</label>
          <input id="f-sort" type="number" value={form.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-maxadjtype" className={labelCls}>Max adjustment</label>
          <select id="f-maxadjtype" value={form.maxAdjType} onChange={(e) => set("maxAdjType", e.target.value)} className={inputCls}>
            <option value="none">none</option>
            <option value="pct">pct</option>
            <option value="points">points</option>
          </select>
        </div>
        {form.maxAdjType !== "none" && (
          <div>
            <label htmlFor="f-maxadjval" className={labelCls}>Max adjustment value</label>
            <input id="f-maxadjval" type="number" step="any" value={form.maxAdjValue} onChange={(e) => set("maxAdjValue", e.target.value)} className={inputCls} />
          </div>
        )}
        <div>
          <label htmlFor="f-stackgroup" className={labelCls}>Stack group (optional)</label>
          <input id="f-stackgroup" value={form.stackGroup} onChange={(e) => set("stackGroup", e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="f-template" className={labelCls}>Public explanation template</label>
          <input id="f-template" value={form.publicTemplate} onChange={(e) => set("publicTemplate", e.target.value)} placeholder="Side {side} ..." className={inputCls} />
        </div>
        <fieldset className="sm:col-span-2 flex flex-wrap gap-4">
          <legend className="sr-only">Flags</legend>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.player} onChange={(e) => set("player", e.target.checked)} /> player assets
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.pick} onChange={(e) => set("pick", e.target.checked)} /> pick assets
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.stackable} onChange={(e) => set("stackable", e.target.checked)} /> stackable
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.enabled} onChange={(e) => set("enabled", e.target.checked)} /> enabled
          </label>
        </fieldset>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="ss-btn ss-btn-sm"
        >
          {form.ruleId ? "Save rule" : "Add rule"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
