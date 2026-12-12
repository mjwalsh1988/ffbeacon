import "server-only";
import { cookies } from "next/headers";
import { EDITION_COOKIE, parseEdition, type Edition } from "@/lib/edition";

/**
 * The edition this request should render in. A request-scoped cookie read
 * with no network round trip, the same kind of read the site header already
 * makes on every page.
 */
export async function readEdition(): Promise<Edition> {
  const store = await cookies();
  return parseEdition(store.get(EDITION_COOKIE)?.value);
}
