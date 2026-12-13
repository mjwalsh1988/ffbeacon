/**
 * The chain of earlier and later Relays for one story, on the permalink page.
 * Two labeled lists of cards, each omitted when empty, so a reader moving by
 * heading meets "Earlier reports" and "Later reports" only when there are any.
 *
 * Server component.
 */

import { RelayCard } from "./relay-card";
import type { RelayCardData } from "@/lib/relays/load";

export function RelayChain({ earlier, later }: { earlier: RelayCardData[]; later: RelayCardData[] }) {
  if (earlier.length === 0 && later.length === 0) return null;
  return (
    <>
      {earlier.length > 0 && (
        <section aria-labelledby="relay-earlier-heading" className="mt-12">
          <h2 id="relay-earlier-heading" className="ss-display mb-6 text-[28px] text-ink sm:text-[32px]">
            Earlier reports on this story
          </h2>
          <ul role="list">
            {earlier.map((r) => (
              <li key={r.id}>
                <RelayCard relay={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {later.length > 0 && (
        <section aria-labelledby="relay-later-heading" className="mt-12">
          <h2 id="relay-later-heading" className="ss-display mb-6 text-[28px] text-ink sm:text-[32px]">
            Later reports on this story
          </h2>
          <ul role="list">
            {later.map((r) => (
              <li key={r.id}>
                <RelayCard relay={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
