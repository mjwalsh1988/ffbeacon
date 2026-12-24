import { manualWords } from "@/components/commerce/manual-words";
import type { CommerceSettings } from "./default-settings";

/** "PayPal or Venmo", from the store's settings. Empty when neither is switched on. */
export function manualMethodWords(payments: CommerceSettings["payments"]): string {
  return manualWords([payments.paypal ? "paypal" : "", payments.venmo ? "venmo" : ""]);
}
