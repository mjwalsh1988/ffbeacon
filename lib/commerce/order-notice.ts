/**
 * The one sentence above the pay panel on the order page. The values in the
 * address are matched against fixed ones and never printed.
 */

import { SELLER_EMAIL } from "./constants";

const CONFIRMING = "We are still confirming your payment. This page updates when it lands.";
const BACKED_OUT = "You backed out of the payment page. Nothing was charged.";
export const NOT_OPENED = "We could not open the payment page. Try again, or pay with PayPal or Venmo.";
const ALREADY_OPEN = "You already had this order open, so what you just sent was not added to it.";

export function orderPayNotice(args: {
  confirming: boolean;
  pay: string | undefined;
  existing: string | undefined;
  /** The customer said a PayPal or Venmo payment was sent, so they cannot cancel. */
  reported: boolean;
}): string | null {
  if (args.confirming) return CONFIRMING;
  if (args.pay === "cancelled") return BACKED_OUT;
  if (args.pay === "failed") return NOT_OPENED;
  if (args.existing !== "1") return null;
  return args.reported
    ? `${ALREADY_OPEN} You told us the payment was sent, so this order waits for us to check. Write to ${SELLER_EMAIL} if you want it changed.`
    : `${ALREADY_OPEN} To use your new choices, cancel this order and order again.`;
}
