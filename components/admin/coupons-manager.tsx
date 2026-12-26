"use client";

/**
 * Every coupon as a ruled row, with an inline editor. A coupon is deactivated
 * rather than deleted, because orders reference it. The window inputs read and
 * write Eastern time. The end is a day: a code works to the end of it.
 */

import { useId, useRef, useState } from "react";
import { createCouponAction, saveCouponAction } from "@/app/admin/orders/actions";
import { formatEasternDate } from "@/lib/datetime";
import { formatMoney } from "@/lib/commerce/constants";
import {
  END_BEFORE_START,
  endOfEasternDateIso,
  isStorableEnd,
  UNREADABLE_END,
  UNREADABLE_START,
} from "@/lib/commerce/coupon-expiry";
import { easternLocalToIso, isoToEasternLocal } from "@/lib/commerce/eastern-input";
import type { Coupon, Product } from "@/lib/commerce/types";
import { RULED } from "@/components/league-blueprint/sheet";
import { StatusChip } from "@/components/commerce/status-chip";
import { ActionStatus, ADMIN_BUTTON, ADMIN_FIELD, ADMIN_LABEL, ADMIN_PRIMARY, useOrderAction } from "./order-action";

export type CouponRow = Coupon & {
  redemptions: number;
  /** The locked account's address; null when there is no lock or it could not be read. */
  lockedEmail: string | null;
};
type ProductChoice = Pick<Product, "id" | "name">;

function discountWords(coupon: Coupon): string {
  if (coupon.kind === "percent") {
    return coupon.percent_off === 100 ? "100% off (free)" : `${coupon.percent_off}% off`;
  }
  return `${formatMoney(coupon.amount_off_cents ?? 0)} off`;
}

function scopeWords(coupon: Coupon, products: ProductChoice[]): string {
  if (coupon.product_id) return products.find((p) => p.id === coupon.product_id)?.name ?? "One product";
  if (coupon.product_family) return `${coupon.product_family} family`;
  return "Any product";
}

function lockWords(coupon: CouponRow): string {
  if (!coupon.locked_user_id) return "";
  return coupon.lockedEmail
    ? ` Locked to ${coupon.lockedEmail}.`
    : " Locked to an account whose email could not be read.";
}

function windowWords(coupon: Coupon): string {
  if (!coupon.starts_at && !coupon.expires_at) return "No window";
  const from = coupon.starts_at ? formatEasternDate(coupon.starts_at) : "Now";
  const to = coupon.expires_at ? formatEasternDate(coupon.expires_at) : "no end";
  return `${from} to ${to}`;
}

function CopyCode({ code }: { code: string }) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        type="button"
        aria-label={`Copy code ${code}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setMessage(`${code} copied to clipboard.`);
          } catch {
            setMessage("Clipboard unavailable.");
          }
        }}
        className={ADMIN_BUTTON}
      >
        Copy code
      </button>
      <span role="status" className="sr-only">
        {message}
      </span>
    </>
  );
}

function CouponForm({
  coupon,
  products,
  onDone,
}: {
  coupon: CouponRow | null;
  products: ProductChoice[];
  onDone: () => void;
}) {
  const id = useId();
  const [code, setCode] = useState(coupon?.code ?? "");
  const [kind, setKind] = useState<"percent" | "amount">(coupon?.kind ?? "percent");
  const [percent, setPercent] = useState(String(coupon?.percent_off ?? ""));
  const [amount, setAmount] = useState(coupon?.amount_off_cents ? (coupon.amount_off_cents / 100).toFixed(2) : "");
  const [family, setFamily] = useState(coupon?.product_family ?? "");
  const [productId, setProductId] = useState(coupon?.product_id ?? "");
  const [maxTotal, setMaxTotal] = useState(coupon?.max_redemptions != null ? String(coupon.max_redemptions) : "");
  const [maxUser, setMaxUser] = useState(String(coupon?.max_redemptions_per_user ?? 1));
  const [startsAt, setStartsAt] = useState(isoToEasternLocal(coupon?.starts_at));
  const [expiresAt, setExpiresAt] = useState(isoToEasternLocal(coupon?.expires_at).slice(0, 10));
  const [startError, setStartError] = useState("");
  const startsRef = useRef<HTMLInputElement>(null);
  const [dateError, setDateError] = useState("");
  const expiresRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(coupon?.is_active ?? true);
  const [note, setNote] = useState(coupon?.note ?? "");
  const [lockedEmail, setLockedEmail] = useState(coupon?.lockedEmail ?? "");
  const [appliesTo, setAppliesTo] = useState<"first" | "recurring">(coupon?.applies_to ?? "first");
  // A lock whose address could not be read must not be cleared by an unrelated save.
  const lockUnread = Boolean(coupon?.locked_user_id) && !coupon?.lockedEmail;
  const { run, pending, status, failed } = useOrderAction();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const start = startsAt ? easternLocalToIso(startsAt) : null;
    const unread = start ? !isStorableEnd(new Date(start)) : startsAt !== "" || startsRef.current?.validity?.badInput;
    if (unread) {
      setStartError(UNREADABLE_START);
      startsRef.current?.focus();
      return;
    }
    const end = endOfEasternDateIso(expiresAt);
    // A half typed date reads as empty, and empty would mean the code never expires.
    if (!end && (expiresAt !== "" || expiresRef.current?.validity?.badInput)) {
      setDateError(UNREADABLE_END);
      expiresRef.current?.focus();
      return;
    }
    if (start && end && Date.parse(end) <= Date.parse(start)) {
      setDateError(END_BEFORE_START);
      expiresRef.current?.focus();
      return;
    }
    const payload = {
      id: coupon?.id ?? null,
      code,
      kind,
      percentOff: kind === "percent" ? Number(percent) || null : null,
      amountOffCents: kind === "amount" ? Math.round(Number(amount) * 100) || null : null,
      productFamily: family.trim() || null,
      productId: productId || null,
      maxRedemptions: maxTotal.trim() ? Number(maxTotal) : null,
      maxRedemptionsPerUser: Number(maxUser),
      startsAt: start,
      expiresAt: end,
      isActive: active,
      note: note.trim() || null,
      appliesTo,
      ...(lockUnread && !lockedEmail.trim() ? {} : { lockedEmail: lockedEmail.trim() || null }),
    };
    run(() => (coupon ? saveCouponAction(payload) : createCouponAction(payload)), onDone);
  };

  return (
    <form onSubmit={submit} className="space-y-3 py-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor={`${id}-code`} className={ADMIN_LABEL}>
            Code
          </label>
          <input
            id={`${id}-code`}
            type="text"
            maxLength={24}
            readOnly={Boolean(coupon)}
            autoCapitalize="characters"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11 font-mono uppercase ${coupon ? "opacity-70" : ""}`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-kind`} className={ADMIN_LABEL}>
            Kind
          </label>
          <select
            id={`${id}-kind`}
            value={kind}
            onChange={(event) => setKind(event.target.value as "percent" | "amount")}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="percent">Percent off</option>
            <option value="amount">Amount off</option>
          </select>
        </div>
        {kind === "percent" ? (
          <div>
            <label htmlFor={`${id}-percent`} className={ADMIN_LABEL}>
              Percent off, 1 to 100
            </label>
            <input
              id={`${id}-percent`}
              type="number"
              inputMode="numeric"
              value={percent}
              onChange={(event) => setPercent(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11`}
            />
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-amount`} className={ADMIN_LABEL}>
              Dollars off
            </label>
            <input
              id={`${id}-amount`}
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11 font-mono`}
            />
          </div>
        )}
        <div>
          <label htmlFor={`${id}-family`} className={ADMIN_LABEL}>
            Product family, optional
          </label>
          <input
            id={`${id}-family`}
            type="text"
            value={family}
            onChange={(event) => setFamily(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-product`} className={ADMIN_LABEL}>
            Product, optional
          </label>
          <select
            id={`${id}-product`}
            value={productId}
            onChange={(event) => setProductId(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="">Any product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-max`} className={ADMIN_LABEL}>
            Max redemptions, optional
          </label>
          <input
            id={`${id}-max`}
            type="number"
            inputMode="numeric"
            value={maxTotal}
            onChange={(event) => setMaxTotal(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-peruser`} className={ADMIN_LABEL}>
            Max per customer
          </label>
          <input
            id={`${id}-peruser`}
            type="number"
            inputMode="numeric"
            value={maxUser}
            onChange={(event) => setMaxUser(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-starts`} className={ADMIN_LABEL}>
            Starts at, Eastern, optional
          </label>
          <input
            id={`${id}-starts`}
            type="datetime-local"
            ref={startsRef}
            min="2000-01-01T00:00"
            max="9999-12-30T23:59"
            value={startsAt}
            aria-invalid={startError ? true : undefined}
            aria-describedby={startError ? `${id}-starts-error` : undefined}
            onChange={(event) => {
              setStartsAt(event.target.value);
              setStartError("");
              // The end may only have been wrong against the old start.
              setDateError("");
            }}
            className={`${ADMIN_FIELD} min-h-11`}
          />
          {startError && (
            <p id={`${id}-starts-error`} role="alert" className="mt-1 text-sm font-medium text-signal-danger">
              {startError}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-expires`} className={ADMIN_LABEL}>
            Last day, Eastern, optional
          </label>
          <input
            id={`${id}-expires`}
            type="date"
            ref={expiresRef}
            min="2000-01-01"
            max="9999-12-30"
            value={expiresAt}
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? `${id}-expires-error ${id}-expires-hint` : `${id}-expires-hint`}
            onChange={(event) => {
              setExpiresAt(event.target.value);
              setDateError("");
            }}
            className={`${ADMIN_FIELD} min-h-11`}
          />
          <p id={`${id}-expires-hint`} className="mt-1 text-xs text-ink-muted">
            The code works until 11:59 PM Eastern on this day.
          </p>
          {dateError && (
            <p id={`${id}-expires-error`} role="alert" className="mt-1 text-sm font-medium text-signal-danger">
              {dateError}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-locked`} className={ADMIN_LABEL}>
            Lock to one account, optional
          </label>
          <input
            id={`${id}-locked`}
            type="text"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={lockedEmail}
            aria-describedby={`${id}-locked-hint`}
            onChange={(event) => setLockedEmail(event.target.value)}
            className={`${ADMIN_FIELD} min-h-11`}
          />
          <p id={`${id}-locked-hint`} className="mt-1 text-xs text-ink-muted">
            {lockUnread
              ? "This code is locked to an account whose email could not be read. Leave this empty to keep that lock."
              : "The account's email address. Only that account can use the code."}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-applies`} className={ADMIN_LABEL}>
            Applies to
          </label>
          <select
            id={`${id}-applies`}
            value={appliesTo}
            aria-describedby={`${id}-applies-hint`}
            onChange={(event) => setAppliesTo(event.target.value as "first" | "recurring")}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="first">First payment only</option>
            <option value="recurring">Every renewal too</option>
          </select>
          <p id={`${id}-applies-hint`} className="mt-1 text-xs text-ink-muted">
            Every renewal too only means something on a Beacon Plus membership.
          </p>
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-note`} className={ADMIN_LABEL}>
          Note, admin only
        </label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={ADMIN_FIELD}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
          className="h-5 w-5 shrink-0 accent-accent"
        />
        Active
      </label>
      <button type="submit" disabled={pending} className={`${ADMIN_PRIMARY} w-full sm:w-auto`}>
        {pending ? "Saving..." : coupon ? "Save" : "Add coupon"}
      </button>
      <ActionStatus status={status} failed={failed} />
    </form>
  );
}

export function CouponsManager({
  coupons,
  products,
}: {
  coupons: CouponRow[];
  products: ProductChoice[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="mt-6">
      {coupons.length === 0 ? (
        <p className="py-4 text-sm text-ink-muted">No coupons yet.</p>
      ) : (
        <ul role="list" className={RULED}>
          {coupons.map((coupon) => (
            <li key={coupon.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono text-sm font-bold text-ink">{coupon.code}</span>
                <StatusChip
                  chip={
                    coupon.is_active
                      ? { word: "Active", tone: "positive" }
                      : { word: "Inactive", tone: "muted" }
                  }
                />
                {coupon.source_order_id && <StatusChip chip={{ word: "Included review", tone: "purple" }} />}
                <span className="text-sm text-ink">
                  {discountWords(coupon)}
                  {coupon.applies_to === "recurring" ? ", every renewal too" : ""}
                </span>
              </div>
              <p className="mt-1 break-words text-sm text-ink-muted">
                {scopeWords(coupon, products)}.{" "}
                {coupon.max_redemptions != null
                  ? `${coupon.redemptions} of ${coupon.max_redemptions}`
                  : `${coupon.redemptions}, no cap`}
                . {windowWords(coupon)}.{lockWords(coupon)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyCode code={coupon.code} />
              </div>
              <details className="mt-1">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
                  Edit {coupon.code}
                </summary>
                <CouponForm coupon={coupon} products={products} onDone={() => undefined} />
              </details>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        {adding ? (
          <>
            <h2 className="text-sm font-bold text-ink">Add coupon</h2>
            <CouponForm coupon={null} products={products} onDone={() => setAdding(false)} />
          </>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={ADMIN_BUTTON}>
            Add coupon
          </button>
        )}
      </div>
    </div>
  );
}
