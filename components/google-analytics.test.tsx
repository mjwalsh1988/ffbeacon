import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "@/lib/analytics";
import {
  analyticsStartsOn,
  setAnalyticsChoice,
  syncAnalyticsState,
} from "@/lib/analytics-consent";
import { GoogleAnalyticsHead } from "./google-analytics";

const ID = "G-TEST12345";

/** Runs the real head script in a small page, and returns what it queued for Google. */
function load({
  startsOn = true,
  cookie = "",
  gpc = false,
  path = "/",
  id = ID as string | null,
  refuseCookies = false,
} = {}) {
  const jar = new Map(
    cookie.split("; ").filter(Boolean).map((c) => c.split("=") as [string, string]),
  );
  const writes: string[] = [];
  const document = {
    get cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    set cookie(text: string) {
      writes.push(text);
      if (refuseCookies) return;
      const [name, value] = text.split(";")[0].split("=");
      if (text.includes("Max-Age=0")) jar.delete(name);
      else jar.set(name, value);
    },
  };
  const window = Object.assign(new EventTarget(), {
    location: { pathname: path, protocol: "https:", hostname: "www.ffbeacon.com" },
  }) as unknown as Window & { dataLayer?: IArguments[]; [key: string]: unknown };
  const html = renderToStaticMarkup(<GoogleAnalyticsHead measurementId={id} startsOn={startsOn} />);
  const script = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  // Names the script uses bare resolve to the page's own window, as in a browser.
  new Function("window", "document", "navigator", "location", `with(window){${script}}`)(
    window,
    document,
    { globalPrivacyControl: gpc },
    window.location,
  );
  const queue = () => (window.dataLayer ?? []).map((args) => [...args]);
  return { window, queue, writes, jar, disabled: () => window[`ga-disable-${ID}`] };
}

const names = (queue: unknown[][]) => queue.map((c) => (c[0] === "consent" ? `consent ${c[1]}` : c[0]));

afterEach(() => vi.unstubAllGlobals());

describe("analyticsStartsOn", () => {
  it.each(["DE", "FR", "IE", "NO", "GB", "CH", "gb"])("starts off in %s", (country) => {
    expect(analyticsStartsOn(country, false)).toBe(false);
  });

  it.each(["US", "CA", "AU"])("starts on in %s", (country) => {
    expect(analyticsStartsOn(country, false)).toBe(true);
  });

  it.each([null, undefined, "", "XX", "USA"])("starts off when the country is not known (%j)", (country) => {
    expect(analyticsStartsOn(country, false)).toBe(false);
  });

  it("starts off anywhere with Global Privacy Control", () => {
    expect(analyticsStartsOn("US", true)).toBe(false);
  });
});

describe("the head script", () => {
  it("sets the consent default before the config", () => {
    const page = load();
    expect(names(page.queue())).toEqual(["consent default", "js", "config"]);
    expect(page.queue()[0][2]).toEqual({ analytics_storage: "granted" });
    expect(page.disabled()).toBe(false);
  });

  it.each([
    ["the region starts off", { startsOn: false }],
    ["the browser sends Global Privacy Control", { gpc: true }],
    ["the reader turned it off", { cookie: "ffb-analytics=off" }],
  ])("sends no config when %s", (_, options) => {
    const page = load(options);
    expect(names(page.queue())).toEqual(["consent default"]);
    expect(page.queue()[0][2]).toEqual({ analytics_storage: "denied" });
    expect(page.disabled()).toBe(true);
  });

  it("follows a reader who turned it on over both defaults", () => {
    const page = load({ startsOn: false, gpc: true, cookie: "a=1; ffb-analytics=on; b=2" });
    expect(names(page.queue())).toContain("config");
  });

  it("still measures nothing in admin", () => {
    expect(load({ path: "/admin/orders" }).disabled()).toBe(true);
  });

  it("measures nothing on a draft card", () => {
    expect(load({ path: "/draft-card/abc" }).disabled()).toBe(true);
  });

  it("answers for the switch where the site is not measured, with no Google command", () => {
    const page = load({ id: null });
    expect(page.window.ffAnalyticsOn?.()).toBe(true);
    expect(page.window.gtag).toBeUndefined();
  });
});

describe("changing the choice", () => {
  it("turns off: no event is sent, and Google's cookies go", () => {
    const page = load({ cookie: "_ga=1; _ga_TEST12345=2; _gallery=3" });
    expect(setAnalyticsChoice(false)).toEqual({ on: false, saved: true });
    expect(page.disabled()).toBe(true);
    expect([...page.jar.keys()]).toEqual(["_gallery", "ffb-analytics"]);
    expect(page.writes.some((w) => w.startsWith("_ga=") && w.includes("Domain=.ffbeacon.com"))).toBe(true);
    const before = page.queue().length;
    trackEvent("login", { method: "email" });
    expect(page.queue()).toHaveLength(before);
  });

  it("turns on: consent is granted first, then one config however often it changes", () => {
    const page = load({ startsOn: false });
    expect(setAnalyticsChoice(true)).toEqual({ on: true, saved: true });
    expect(names(page.queue())).toEqual(["consent default", "consent update", "js", "config"]);
    setAnalyticsChoice(false);
    setAnalyticsChoice(true);
    expect(names(page.queue()).filter((n) => n === "config")).toHaveLength(1);
    trackEvent("login", { method: "email" });
    expect(names(page.queue()).at(-1)).toBe("event");
  });

  it("holds off for the open page when the browser keeps no cookie", () => {
    const page = load({ refuseCookies: true });
    expect(setAnalyticsChoice(false)).toEqual({ on: false, saved: false });
    expect(page.disabled()).toBe(true);
    const before = page.queue().length;
    trackEvent("login", { method: "email" });
    expect(page.queue()).toHaveLength(before);
    expect(setAnalyticsChoice(true)).toEqual({ on: true, saved: false });
    expect(page.disabled()).toBe(false);
  });

  it("does not claim to be on when it starts off and the browser keeps no cookie", () => {
    load({ startsOn: false, refuseCookies: true });
    expect(setAnalyticsChoice(true)).toEqual({ on: false, saved: false });
  });

  it("clears the cookies a reader has from before analytics started off for them", () => {
    const page = load({ startsOn: false, cookie: "_ga=1" });
    syncAnalyticsState();
    expect(page.jar.has("_ga")).toBe(false);
    const counted = load({ cookie: "_ga=1" });
    syncAnalyticsState();
    expect(counted.jar.has("_ga")).toBe(true);
  });
});
