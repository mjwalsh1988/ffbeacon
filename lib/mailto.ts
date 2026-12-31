/**
 * A click-to-write link for an address a visitor typed. Both halves are encoded,
 * so a "?" or "&" in the address cannot add a hidden recipient, a subject or
 * body text to the draft. The @ stays literal because some mail apps do not
 * decode it.
 */
export function mailtoHref(address: string, subject?: string): string {
  const at = address.lastIndexOf("@");
  const to =
    at < 0
      ? encodeURIComponent(address)
      : `${encodeURIComponent(address.slice(0, at))}@${encodeURIComponent(address.slice(at + 1))}`;
  return subject ? `mailto:${to}?subject=${encodeURIComponent(subject)}` : `mailto:${to}`;
}
