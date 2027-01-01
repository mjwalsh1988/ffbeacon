import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

/**
 * Signal Sheet theme.
 *
 * Every color is a CSS variable holding an RGB triple, set per edition on the
 * root element in app/globals.css (night is the default, day is the visitor's
 * choice). A utility such as `bg-violet/20` still works because each token is
 * written as rgb(var(--c-x) / <alpha-value>). No component may write a color
 * any other way: use a token here, or `currentColor`.
 *
 * Corner radius is zero across the site, so the radius scale is replaced (not
 * extended) with zeros. A stray `rounded-*` class therefore draws nothing. The
 * logo image is the one round thing, and it is round in its own pixels.
 */
const token = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: ["selector", '[data-edition="night"]'],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    borderRadius: {
      none: "0",
      sm: "0",
      DEFAULT: "0",
      md: "0",
      lg: "0",
      xl: "0",
      "2xl": "0",
      "3xl": "0",
      full: "0",
    },
    extend: {
      colors: {
        // The page. `wash` is the one step off the ground, for a hovered row
        // or a pressed control. `field` is anything you can type into, white
        // in both editions, with `on-field` ink inside it.
        ground: token("ground"),
        wash: token("wash"),
        field: token("field"),
        "on-field": token("on-field"),
        // Kept names from the old theme, so a class written before the
        // redesign lands on the ground rather than on a card. Nothing is a
        // card now: `surface` is the ground and `surface-elevated` is the wash.
        surface: {
          DEFAULT: token("ground"),
          elevated: token("wash"),
        },
        ink: {
          DEFAULT: token("ink"),
          muted: token("ink-muted"),
          subtle: token("ink-subtle"),
        },
        // Rules, in three strengths (the hierarchy is written out at the top
        // of app/globals.css). `border-line` is the mid rule: it opens a
        // section and bounds a control, and clears 3 to 1 in both editions.
        // `border-line-soft` is the quiet one between rows of a list or table
        // and must never be the only sign of anything. `border-line-strong`
        // is full ink, for the one heavy rule under the masthead and a
        // hovered or chosen control (`line-accent` is the same ink, the name
        // older hover classes use).
        line: {
          DEFAULT: token("rule"),
          soft: token("rule-soft"),
          strong: token("ink"),
          accent: token("ink"),
        },
        // Beacon violet. DEFAULT is the fill and always carries `on-violet`
        // text. `violet-ink` is violet as text or as a thin line, a lighter
        // shade on the night ground where the fill would fail contrast.
        violet: {
          DEFAULT: token("violet"),
          ink: token("violet-ink"),
        },
        "on-violet": token("on-violet"),
        // Lamp yellow: the one highlight per screen, always with `on-lamp`.
        lamp: token("lamp"),
        "on-lamp": token("on-lamp"),
        // Flare red. DEFAULT is the fill with `on-flare` text; `flare-ink` is
        // red as text.
        flare: {
          DEFAULT: token("flare"),
          ink: token("flare-ink"),
        },
        "on-flare": token("on-flare"),
        // The small label above a heading: violet by day, lamp by night.
        accent: token("accent"),
        // The focus outline, 3:1 or better against the ground in each edition.
        focus: token("focus"),
        signal: {
          // Up, gained, saved. Ink, because movement is written in words and
          // signs and never carried by a hue.
          success: token("ink"),
          positive: token("ink"),
          warning: token("warning"),
          // Red as TEXT. A filled destructive control uses danger-deep.
          danger: token("flare-ink"),
          "danger-deep": token("flare"),
        },
        // The heat scale of a grade, cool to hot.
        heat: {
          1: token("heat-1"),
          2: token("heat-2"),
          3: token("heat-3"),
          4: token("heat-4"),
          5: token("heat-5"),
        },
        // Chart series by position. A series is also told apart by its dash
        // pattern and its direct label, so these only need to be legible.
        position: {
          qb: token("ink"),
          rb: token("violet-ink"),
          wr: token("ink-subtle"),
          te: token("warning"),
          k: token("ink-muted"),
          def: token("ink-muted"),
          dl: token("flare-ink"),
          lb: token("ink-muted"),
          db: token("ink-subtle"),
        },
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        display: ["var(--font-display)", "Big Shoulders Fallback", "Arial Narrow", "sans-serif"],
      },
      // The small text steps are a touch larger and looser than Tailwind's
      // own, so a caption or a table cell is never cramped: 13, 15, 16 and
      // 18 px with 1.5 to 1.6 line height.
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.5" }],
        sm: ["0.9375rem", { lineHeight: "1.55" }],
        base: ["1rem", { lineHeight: "1.6" }],
        lg: ["1.125rem", { lineHeight: "1.55" }],
      },
      maxWidth: {
        reading: "804px",
        standard: "1224px",
        wide: "1464px",
      },
      borderWidth: {
        3: "3px",
        6: "6px",
      },
      outlineWidth: {
        3: "3px",
      },
      transitionDuration: {
        DEFAULT: "180ms",
      },
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [
    // The width of a report sheet or of its body column, not of the screen
    // (.ss-sheet-contained in app/globals.css).
    plugin(({ addVariant }) => {
      addVariant("sheet-md", "@container sheet (min-width: 35rem)");
      addVariant("sheet-lg", "@container sheet (min-width: 46rem)");
      addVariant("body-sm", "@container sheet-body (min-width: 32rem)");
      addVariant("body-md", "@container sheet-body (min-width: 44rem)");
      addVariant("body-lg", "@container sheet-body (min-width: 56rem)");
      // A mock draft room that has the whole screen (use-room-maximized.ts).
      addVariant("room-max", "html[data-room-max] &");
    }),
  ],
};

export default config;
