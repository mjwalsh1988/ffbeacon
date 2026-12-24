/**
 * "PayPal", "Venmo" or "PayPal or Venmo", from the methods switched on, so no
 * sentence offers one that is off. Empty when neither is on.
 */
export function manualWords(methods: readonly string[]): string {
  return [methods.includes("paypal") && "PayPal", methods.includes("venmo") && "Venmo"]
    .filter(Boolean)
    .join(" or ");
}
