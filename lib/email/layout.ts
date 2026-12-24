/**
 * FF Beacon branded email shell: the Signal Sheet night edition.
 *
 * Email clients cannot read CSS variables, so this file is the ONE email
 * palette (EMAIL_COLORS) and every template reads it. Flat ground, ink text,
 * square buttons, 3 px and 1 px rules, no gradients, no rounded corners, no
 * shadows. Table-based, inline-styled HTML with web-safe font stacks (Arial
 * Narrow / Arial for headings, Arial for text, Courier New for figures).
 *
 * The color-scheme meta tags declare the email dark on purpose, because the
 * ground is already dark. That is a request: some mail clients ignore it and
 * recolor the email light, so no surface here may be painted a color that
 * only works on a dark page.
 *
 * Every cell also carries an explicit bgcolor attribute alongside inline CSS so
 * a client that drops CSS still paints the right surface. buildBrandedEmail()
 * returns { html, text }; pass inner content as escaped HTML plus a plain-text
 * body.
 */

import { SITE } from "@/lib/site";

/** The night edition as literal hex. Violet and flare as TEXT use the lighter inks. */
export const EMAIL_COLORS = {
  ground: "#121019",
  ink: "#EDEEE9",
  muted: "#C4C6BF",
  link: "#B9A4FF", // violet as text
  violet: "#5A1EF5", // violet fill, white text
  lamp: "#EEF23B", // the one highlight, #111312 text
  onLamp: "#111312",
  flare: "#B92D14", // flare fill, white text
  flareInk: "#FF8A73", // flare as text
  white: "#FFFFFF",
} as const;

const C = EMAIL_COLORS;
const FONT_HEAD = "'Arial Narrow',Arial,Helvetica,sans-serif";
const FONT_BODY = "Arial,Helvetica,sans-serif";
const FONT_MONO = "'Courier New',Courier,monospace";

/** Absolute site origin for links/images in email (never a relative URL). */
function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? SITE.url ?? "https://ffbeacon.com";
  // Real inboxes can't reach localhost; fall back to the production origin.
  if (/localhost|127\.0\.0\.1/.test(raw)) return "https://ffbeacon.com";
  return raw.replace(/\/$/, "");
}

export const EMAIL_SITE_URL = siteUrl();
export const EMAIL_DISCORD_URL = `${EMAIL_SITE_URL}/join`;
export const EMAIL_TAGLINE = SITE.tagline; // "Your signal through the fantasy noise."

/** Escape a string for safe interpolation into HTML email markup. */
export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The main action: a square lamp button with dark text (solid bgcolor, no VML needed). */
export function emailButton(label: string, href: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 4px;">
      <tr>
        <td align="center" bgcolor="${C.lamp}" style="background-color:${C.lamp};">
          <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 30px;font-family:${FONT_BODY};font-size:15px;font-weight:bold;color:${C.onLamp};text-decoration:none;">${esc(label)}</a>
        </td>
      </tr>
    </table>`;
}

const SOCIALS: Array<{ label: string; href: string; icon: string }> = [
  { label: "Discord", href: EMAIL_DISCORD_URL, icon: "social-discord.png" },
  { label: "X", href: "https://x.com/ffbeacon", icon: "social-x.png" },
  { label: "TikTok", href: "https://tiktok.com/@ffbeacon", icon: "social-tiktok.png" },
  { label: "YouTube", href: "https://www.youtube.com/@FFBeacon", icon: "social-youtube.png" },
  { label: "Instagram", href: "https://instagram.com/ffbeacon", icon: "social-instagram.png" },
];

/** Centered row of image-based social icons . */
function socialRow(): string {
  const cells = SOCIALS.map(
    (s) => `
        <td style="padding:0 10px 0 0;">
          <a href="${esc(s.href)}" target="_blank" style="text-decoration:none;">
            <img src="${EMAIL_SITE_URL}/img/email/${s.icon}" width="38" height="38" alt="FF Beacon on ${esc(s.label)}" style="display:block;border:0;outline:none;text-decoration:none;width:38px;height:38px;" />
          </a>
        </td>`,
  ).join("");
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
      <tr>${cells}</tr>
    </table>`;
}

/**
 * Wrap inner HTML in the full branded shell. `preheader` is the hidden inbox
 * preview line. `innerHtml` should be table-cell-safe HTML (paragraphs, tables).
 */
export function buildBrandedEmail(opts: {
  title: string;
  preheader: string;
  innerHtml: string;
  textBody: string;
}): { html: string; text: string } {
  // The bare mark on a transparent ground, set in a square violet frame drawn
  // in HTML. The frame cell is painted the same ground as the page around it,
  // so it reads dark in the email as written, and a mail client that recolors
  // the page recolors the frame with it. A white cell here stood out as a
  // light box on the dark page and was turned dark by clients that showed the
  // rest of the email light.
  // Under /img/email/, the one folder the site's bot protection lets mail
  // proxies load. An image anywhere else is challenged and shows as a blank.
  const logo = `${EMAIL_SITE_URL}/img/email/ff-beacon-logo.png`;

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${esc(opts.title)}</title>
  <style>
    :root { color-scheme: dark; supported-color-schemes: dark; }
    body { margin:0; padding:0; width:100% !important; background-color:${C.ground}; }
    a { color:${C.link}; }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${C.ground};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.ground};font-size:1px;line-height:1px;">${esc(opts.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ground}" style="background-color:${C.ground};">
    <tr>
      <td align="center" bgcolor="${C.ground}" style="background-color:${C.ground};padding:28px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <!-- Header / brand: 6 px ink rule, then the logo -->
          <tr>
            <td align="left" bgcolor="${C.ground}" style="background-color:${C.ground};border-top:6px solid ${C.ink};padding:24px 0 18px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="${C.ground}" style="background-color:${C.ground};border:2px solid ${C.violet};padding:11px 10px 12px;">
                    <img src="${logo}" width="72" height="69" alt="FF Beacon" style="display:block;border:0;outline:none;text-decoration:none;width:72px;height:69px;font-family:${FONT_BODY};font-size:12px;font-weight:bold;color:${C.ink};" />
                  </td>
                </tr>
              </table>
              <p style="margin:14px 0 0;font-family:${FONT_MONO};font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:${C.muted};">${esc(EMAIL_TAGLINE)}</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td bgcolor="${C.ground}" style="background-color:${C.ground};border-top:3px solid ${C.ink};padding:6px 0 30px;">
              ${opts.innerHtml}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td align="left" bgcolor="${C.ground}" style="background-color:${C.ground};border-top:1px solid ${C.ink};padding:22px 0 8px;">
              ${socialRow()}
              <p style="margin:18px 0 4px;font-family:${FONT_BODY};font-size:14px;">
                <a href="${EMAIL_SITE_URL}" target="_blank" style="color:${C.link};text-decoration:underline;font-weight:bold;">ffbeacon.com</a>
              </p>
              <p style="margin:0;font-family:${FONT_BODY};font-size:12px;line-height:1.6;color:${C.muted};">
                ${esc(EMAIL_TAGLINE)}<br />
                &copy; ${new Date().getFullYear()} FF Beacon. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `${opts.textBody.trim()}

FF Beacon
${EMAIL_TAGLINE}
${EMAIL_SITE_URL}
Discord: ${EMAIL_DISCORD_URL}`;

  return { html, text };
}

/** A standard body paragraph. */
export function emailParagraph(html: string): string {
  return `<p style="margin:16px 0 0;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:${C.ink};">${html}</p>`;
}

/** A body heading: Arial Narrow, bold, uppercase. */
export function emailHeading(text: string): string {
  return `<h1 style="margin:22px 0 0;font-family:${FONT_HEAD};font-size:30px;line-height:1.15;font-weight:bold;text-transform:uppercase;color:${C.ink};">${esc(text)}</h1>`;
}

/**
 * A second-level body heading.
 *
 * `emailHeading` emits an h1, which is right for the one heading that names the
 * message. An email with two of them has no structure for a reader navigating by
 * heading, and the donation receipt was the first message here to need a second
 * level. Same type, one step down in size.
 */
export function emailSubheading(text: string): string {
  return `<h2 style="margin:22px 0 0;font-family:${FONT_HEAD};font-size:20px;line-height:1.25;font-weight:bold;text-transform:uppercase;color:${C.ink};">${esc(text)}</h2>`;
}

/**
 * A numbered step list (square number + title + body + link). `body` is raw HTML
 * so a step can include an inline link; pass only trusted static copy there.
 * `title` and `linkLabel` are escaped.
 */
export function emailStepList(
  steps: Array<{ title: string; body: string; linkLabel: string; href: string }>,
): string {
  return steps
    .map(
      (s, i) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-top:1px solid ${C.ink};">
      <tr>
        <td valign="top" width="42" style="width:42px;padding-top:12px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td align="center" valign="middle" width="30" height="30" bgcolor="${C.violet}" style="width:30px;height:30px;background-color:${C.violet};color:${C.white};font-family:${FONT_MONO};font-size:14px;font-weight:bold;line-height:30px;">${i + 1}</td>
            </tr>
          </table>
        </td>
        <td valign="top" style="padding-top:12px;">
          <p style="margin:0;font-family:${FONT_BODY};font-size:16px;font-weight:bold;color:${C.ink};">${esc(s.title)}</p>
          <p style="margin:5px 0 0;font-family:${FONT_BODY};font-size:14px;line-height:1.6;color:${C.ink};">${s.body}</p>
          <p style="margin:7px 0 0;font-family:${FONT_BODY};font-size:14px;"><a href="${esc(s.href)}" target="_blank" style="color:${C.link};font-weight:bold;text-decoration:underline;">${esc(s.linkLabel)}</a></p>
        </td>
      </tr>
    </table>`,
    )
    .join("");
}

/** The visitor's input echoed back: a 3 px rule on top, 1 px rules between rows, labels in Courier New. */
export function emailQuoteCard(rows: Array<{ label: string; value: string }>): string {
  const body = rows
    .map(
      (r) => `
      <tr>
        <td style="padding:11px 0 0;border-top:1px solid ${C.ink};font-family:${FONT_MONO};font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.08em;color:${C.link};">${esc(r.label)}</td>
      </tr>
      <tr>
        <td style="padding:3px 0 12px;font-family:${FONT_BODY};font-size:15px;line-height:1.55;color:${C.ink};">${esc(r.value)}</td>
      </tr>`,
    )
    .join("");
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;border-top:3px solid ${C.ink};">
      ${body}
    </table>`;
}
