import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";

/**
 * The cockpit home for a member who has not saved a Sleeper username yet
 * (CK-T132): one heading, one form, one line. Nothing else league-related.
 *
 * SaveHandleForm refreshes the route after a save, so the same page comes back
 * with the league list in this block's place.
 */
export function CockpitSaveHandle() {
  return (
    <section aria-labelledby="cockpit-save-heading">
      <h2
        id="cockpit-save-heading"
        className="ss-display text-[28px] sm:text-[32px]"
      >
        One step and your cockpit is ready
      </h2>
      <div className="mt-6 max-w-xl">
        <SaveHandleForm
          label="Your Sleeper username"
          submitLabel="Save and open my cockpit"
        />
      </div>
      <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">
        We ask once. After this, every tool opens with your leagues loaded.
      </p>
    </section>
  );
}
