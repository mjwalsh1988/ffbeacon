import { SaveHandleNotice } from "@/components/sleeper-handle/save-handle-notice";

/**
 * The home page's way in for a reader who is not signed in (CK-T131): type a
 * Sleeper username, land on League Pulse with the leagues listed.
 *
 * A plain GET form. No script, no state and no Sleeper request from the home
 * page: the browser goes to /tools/league-pulse?username=..., and that page
 * does the lookup it has always done for a username on its URL.
 *
 * The field and the button are the site's own (ss-field, ss-btn), both 48 px
 * tall. They stack on a phone and sit side by side from the sm breakpoint.
 * The save notice sits directly under the form and returns a new member to
 * the home page.
 *
 * Server-safe, no hooks.
 */
export function GuestHomeForm() {
  return (
    <div className="mt-6 max-w-xl">
      <form
        action="/tools/league-pulse"
        method="get"
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 sm:flex-1">
          <label htmlFor="home-sleeper-username" className="ss-field-label">
            Sleeper username
          </label>
          <input
            id="home-sleeper-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="ss-field"
          />
        </div>
        <button type="submit" className="ss-btn ss-btn-violet w-full sm:w-auto">
          Show my leagues
        </button>
      </form>
      <SaveHandleNotice state="guest" nextPath="/" />
    </div>
  );
}
