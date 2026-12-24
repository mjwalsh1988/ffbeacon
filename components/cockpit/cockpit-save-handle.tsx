import { COCKPIT_SAVE_HEADING_ID } from "@/lib/cockpit/member-home";
import type { SleeperSaveLimit } from "@/lib/sleeper-handle/types";
import { CockpitSaveHandleForm } from "@/components/cockpit/cockpit-save-handle-form";

/**
 * The cockpit home for a member who has not saved a Sleeper username yet
 * (CK-T132): one heading, one form, one line. Nothing else league-related.
 *
 * SaveHandleForm refreshes the route after a save, so the same page comes back
 * with the league list in this block's place. The league area around this
 * block watches for this heading to leave and moves focus to the list
 * (cockpit-league-area.tsx), so the heading id is shared with it.
 */
export function CockpitSaveHandle({ limit }: { limit?: SleeperSaveLimit | null }) {
  return (
    <section aria-labelledby={COCKPIT_SAVE_HEADING_ID}>
      <h2
        id={COCKPIT_SAVE_HEADING_ID}
        className="ss-display text-[28px] sm:text-[32px]"
      >
        One step and your Signal is ready
      </h2>
      <div className="mt-6 max-w-xl">
        <CockpitSaveHandleForm limit={limit} />
      </div>
      <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">
        We ask once. After this, every tool opens with your leagues loaded.
      </p>
    </section>
  );
}
