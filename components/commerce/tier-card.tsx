/**
 * A review as a ruled column: a heavy rule on top, the price set in the display
 * face and one main action underneath. The checkout choice is the one place a
 * box is kept, because it is a control.
 *
 * Two forms. `TierChoiceCard` is a native radio in a label, for the checkout, with
 * the name as text rather than a heading, because the fieldset legend is the
 * heading. `TierOfferCard` is the same card with a link at its foot, for the offers.
 * `TierCardStatic` has neither, for a reader who cannot order.
 *
 * The price is real text on two spans, neither of them aria-hidden.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, Check } from "lucide-react";
import { withinDays } from "@/lib/commerce/describe";
import { StatusChip } from "./status-chip";

export type TierCardProduct = {
  slug: string;
  name: string;
  badge: string | null;
  tagline: string | null;
  features: string[];
  price_cents: number;
  turnaround_days: number;
};

export function PriceBlock({ cents }: { cents: number }) {
  const dollars = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  return (
    <p className="ss-display leading-none tabular-nums text-ink">
      <span className="text-6xl">${dollars.toLocaleString("en-US")}</span>
      <span className="align-top text-3xl">.{rest}</span>
      <span className="ss-label mt-2 block font-semibold normal-case tracking-normal text-ink-subtle">
        one time
      </span>
    </p>
  );
}

function CardBody({ product }: { product: TierCardProduct }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-lg font-bold text-ink">{product.name}</p>
        {product.badge && <StatusChip chip={{ word: product.badge, tone: "purple" }} />}
      </div>
      <div className="mt-4">
        <PriceBlock cents={product.price_cents} />
      </div>
      {product.tagline && <p className="mt-3 text-sm leading-relaxed text-ink-muted">{product.tagline}</p>}
      <p className="mt-3 text-sm font-bold text-ink">
        Delivered {withinDays(product.turnaround_days)} of payment
      </p>
      <ul role="list" className="mt-4">
        {product.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 border-b border-line py-2 text-sm leading-snug text-ink-muted">
            <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-signal-positive" />
            <span className="min-w-0">{feature}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

const SHELL = "block pt-4";

export function TierChoiceCard({
  product,
  name,
  checked,
  onChange,
}: {
  product: TierCardProduct;
  name: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={`${SHELL} group cursor-pointer border-2 border-line px-4 pb-4 hover:bg-wash has-[:checked]:border-t-6 has-[:checked]:bg-wash has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus`}
    >
      <input
        type="radio"
        name={name}
        value={product.slug}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      <CardBody product={product} />
      {/* The border weight is not the only sign of the choice: a word appears with it. */}
      <span className="mt-4 hidden items-center gap-1.5 text-xs font-bold text-ink group-has-[:checked]:inline-flex">
        <Check aria-hidden="true" className="h-4 w-4" />
        Selected
      </span>
    </label>
  );
}

/** The heavier rule for the review we point at (the one carrying a badge). */
const HIGHLIGHT = "border-t-6 border-line";

export function TierCardStatic({
  product,
  footer,
  highlight = false,
}: {
  product: TierCardProduct;
  footer?: ReactNode;
  /** Sets a 6 px top rule instead of 3 px, for the review the offer leads with. */
  highlight?: boolean;
}) {
  return (
    <div className={`${SHELL} flex flex-col ${highlight ? HIGHLIGHT : "border-t-3 border-line"}`}>
      <CardBody product={product} />
      {footer && <div className="mt-auto pt-5">{footer}</div>}
    </div>
  );
}

export function TierOfferCard({
  product,
  href,
  highlight = false,
}: {
  product: TierCardProduct;
  href: string;
  highlight?: boolean;
}) {
  return (
    <TierCardStatic
      product={product}
      highlight={highlight}
      footer={
        <Link
          href={href as Route}
          className="ss-btn w-full"
        >
          Order the {product.name}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      }
    />
  );
}
