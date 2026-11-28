/**
 * The domain of an email address, and whether it is a known disposable one.
 *
 * Pure. The list is lib/account-tracking/disposable-email-domains.ts, which is
 * best effort: a miss here means nothing, and a hit is one advisory signal.
 */

import { DISPOSABLE_EMAIL_DOMAINS } from "@/lib/account-tracking/disposable-email-domains";

const DISPOSABLE = new Set(DISPOSABLE_EMAIL_DOMAINS);

/** A domain is at most 253 characters. Anything longer is not one. */
const DOMAIN_MAX_CHARS = 253;

function normalizeDomain(domain: string | null | undefined): string | null {
  if (typeof domain !== "string") return null;
  const text = domain.trim().toLowerCase().replace(/\.+$/, "");
  if (!text || text.length > DOMAIN_MAX_CHARS) return null;
  if (!/^[a-z0-9.-]+$/.test(text)) return null;
  return text;
}

/** The lowercase domain after the last @, or null when there is none. */
export function emailDomainOf(email: string | null | undefined): string | null {
  if (typeof email !== "string") return null;
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  return normalizeDomain(email.slice(at + 1));
}

/**
 * Whether a domain is on the disposable list, or is a subdomain of one that
 * is.
 *
 * The match is on whole labels from the right: "mx.mailinator.com" matches
 * "mailinator.com", while "notreallymailinator.example" and
 * "mailinator.com.example.org" do not. A single label on its own (a bare top
 * level domain) never matches.
 */
export function isDisposableEmailDomain(domain: string | null | undefined): boolean {
  const text = normalizeDomain(domain);
  if (!text) return false;
  const labels = text.split(".");
  for (let start = 0; start <= labels.length - 2; start += 1) {
    if (DISPOSABLE.has(labels.slice(start).join("."))) return true;
  }
  return false;
}

/** Whether an email address is at a known disposable domain. */
export function isDisposableEmail(email: string | null | undefined): boolean {
  return isDisposableEmailDomain(emailDomainOf(email));
}
