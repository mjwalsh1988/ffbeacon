/**
 * Builds the account emails that Supabase Auth sends (confirm sign up, sign-in
 * link, password and email changes, security notices) from the same branded
 * shell as every other FF Beacon email (lib/email/layout.ts), so a member sees
 * one design no matter which system sent the message.
 *
 * Supabase stores these templates in the dashboard (Authentication, Emails),
 * not in this repo, and fills the {{ .Placeholders }} itself when it sends.
 * This script is the source of truth for them: change the copy here, run
 *
 *   npx tsx scripts/build-auth-email-templates.ts
 *
 * then paste each file in data/auth-email-templates/ into the matching
 * template in the dashboard, with its subject from subjects.json.
 *
 * Two things differ from the shell on purpose. The copyright line carries no
 * year, because a stored template cannot work one out and a fixed year goes
 * stale. And there is no plain-text part, because Supabase sends HTML only.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  EMAIL_SITE_URL,
  buildBrandedEmail,
  emailButton,
  emailHeading,
  emailParagraph,
  EMAIL_COLORS,
} from "@/lib/email/layout";

const OUT_DIR = join(process.cwd(), "data", "auth-email-templates");

const LINK_STYLE = `color:${EMAIL_COLORS.link};font-weight:bold;text-decoration:underline;`;
const CONTACT_LINK = `<a href="${EMAIL_SITE_URL}/contact" target="_blank" style="${LINK_STYLE}">contact us</a>`;
const ACCOUNT_LINK = `<a href="${EMAIL_SITE_URL}/my-beacon/account" target="_blank" style="${LINK_STYLE}">your account page</a>`;

/**
 * The address for anyone whose mail app does not show the button. Plain text
 * on purpose: as a second link its name would be the whole tokenized address,
 * which a screen reader reads out in full right after the button.
 */
function linkFallback(address = "{{ .ConfirmationURL }}"): string {
  return `<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:${EMAIL_COLORS.muted};word-break:break-all;">If the button does not work, copy this address into your browser:<br />${address}</p>`;
}

/**
 * The reset password link goes to our own route with the token, not through
 * Supabase's {{ .ConfirmationURL }}. That address would sign the reader in
 * through /auth/callback, which only works in the browser that asked, and a
 * reset is often opened on another device. lib/password-reset.ts has the flow.
 */
const RESET_PASSWORD_URL = `${EMAIL_SITE_URL}/auth/reset?token_hash={{ .TokenHash }}`;

/**
 * The sign-in and confirm sign up links go to our own page with the token, for
 * the same reason. {{ .RedirectTo }} is what the sign-in form asked to come
 * back to, and it must stay LAST. lib/auth/email-link.ts has the flow.
 */
const SIGN_IN_URL = `${EMAIL_SITE_URL}/auth/callback/email?token_hash={{ .TokenHash }}&type=email&redirect_to={{ .RedirectTo }}`;
/** The same address written as text inside HTML. */
const SIGN_IN_URL_TEXT = SIGN_IN_URL.replaceAll("&", "&amp;");

/** A one-time code, large and spaced so it is easy to read and to copy. */
function codeBox(): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;border-top:3px solid ${EMAIL_COLORS.ink};border-bottom:1px solid ${EMAIL_COLORS.ink};">
      <tr>
        <td align="center" style="padding:18px;font-family:'Courier New',Courier,monospace;font-size:28px;font-weight:bold;letter-spacing:0.2em;color:${EMAIL_COLORS.lamp};">{{ .Token }}</td>
      </tr>
    </table>`;
}

/** The closing line of every security notice. */
function notYou(): string {
  return emailParagraph(
    `If this was you, there is nothing to do. If it was not, review ${ACCOUNT_LINK} and ${CONTACT_LINK} right away.`,
  );
}

type Template = {
  /** The template's address in the Supabase dashboard, and the file name. */
  slug: string;
  subject: string;
  preheader: string;
  inner: string;
};

const TEMPLATES: Template[] = [
  {
    slug: "confirm-sign-up",
    subject: "Confirm your FF Beacon account",
    preheader: "One step left: confirm your email address.",
    inner: `
    ${emailHeading("Confirm your email address")}
    ${emailParagraph("Thanks for signing up for FF Beacon. Confirm this email address to finish creating your account.")}
    ${emailButton("Confirm email address", SIGN_IN_URL)}
    ${linkFallback(SIGN_IN_URL_TEXT)}
    ${emailParagraph("If you did not sign up, you can ignore this email.")}`,
  },
  {
    slug: "invite-user",
    subject: "You are invited to FF Beacon",
    preheader: "Accept your invitation to create an FF Beacon account.",
    inner: `
    ${emailHeading("You are invited to FF Beacon")}
    ${emailParagraph("You have been invited to create an FF Beacon account. Accept the invitation to get started.")}
    ${emailButton("Accept the invitation", "{{ .ConfirmationURL }}")}
    ${linkFallback()}
    ${emailParagraph("If you were not expecting this, you can ignore this email.")}`,
  },
  {
    slug: "magic-link-or-otp",
    subject: "Your FF Beacon sign-in link",
    preheader: "Your one-time link to sign in to FF Beacon.",
    inner: `
    ${emailHeading("Sign in to FF Beacon")}
    ${emailParagraph("Use the button below to sign in. The link works once and expires in one hour.")}
    ${emailButton("Sign in to FF Beacon", SIGN_IN_URL)}
    ${linkFallback(SIGN_IN_URL_TEXT)}
    ${emailParagraph("If you did not ask for this link, you can ignore this email. Nobody can sign in without it.")}`,
  },
  {
    slug: "change-email-address",
    subject: "Confirm your new FF Beacon email address",
    preheader: "Confirm the change to your FF Beacon email address.",
    inner: `
    ${emailHeading("Confirm your new email address")}
    ${emailParagraph("You asked to change the email address on your FF Beacon account from <strong>{{ .Email }}</strong> to <strong>{{ .NewEmail }}</strong>.")}
    ${emailParagraph("We send this message to both addresses, and the change happens once it is confirmed from each one.")}
    ${emailButton("Confirm email change", "{{ .ConfirmationURL }}")}
    ${linkFallback()}
    ${emailParagraph(`If you did not ask for this change, do not use the button. Change your password on ${ACCOUNT_LINK} instead.`)}`,
  },
  {
    slug: "reset-password",
    subject: "Reset your FF Beacon password",
    preheader: "Use this link to reset your FF Beacon password.",
    inner: `
    ${emailHeading("Reset your password")}
    ${emailParagraph("We received a request to reset the password for your FF Beacon account. The link works once and expires in one hour.")}
    ${emailButton("Reset password", RESET_PASSWORD_URL)}
    ${linkFallback(RESET_PASSWORD_URL)}
    ${emailParagraph("If you did not ask for this, you can ignore this email. Your password stays the same.")}`,
  },
  {
    slug: "reauthentication",
    subject: "{{ .Token }} is your FF Beacon verification code",
    preheader: "Your FF Beacon verification code.",
    inner: `
    ${emailHeading("Your verification code")}
    ${emailParagraph("Enter this code on FF Beacon to confirm it is you. It expires in one hour.")}
    ${codeBox()}
    ${emailParagraph(`If you did not ask for a code, someone may be signed in to your account. Review ${ACCOUNT_LINK}.`)}`,
  },
  {
    slug: "password-changed",
    subject: "Your FF Beacon password was changed",
    preheader: "The password on your FF Beacon account was changed.",
    inner: `
    ${emailHeading("Your password was changed")}
    ${emailParagraph("The password for the FF Beacon account <strong>{{ .Email }}</strong> was just changed.")}
    ${notYou()}`,
  },
  {
    slug: "email-address-changed",
    subject: "Your FF Beacon email address was changed",
    preheader: "The email address on your FF Beacon account was changed.",
    inner: `
    ${emailHeading("Your email address was changed")}
    ${emailParagraph("The email address on your FF Beacon account was changed from <strong>{{ .OldEmail }}</strong> to <strong>{{ .Email }}</strong>.")}
    ${notYou()}`,
  },
  {
    slug: "phone-number-changed",
    subject: "Your FF Beacon phone number was changed",
    preheader: "The phone number on your FF Beacon account was changed.",
    inner: `
    ${emailHeading("Your phone number was changed")}
    ${emailParagraph("The phone number on the FF Beacon account <strong>{{ .Email }}</strong> was changed from <strong>{{ .OldPhone }}</strong> to <strong>{{ .Phone }}</strong>.")}
    ${notYou()}`,
  },
  {
    slug: "sign-in-method-linked",
    subject: "A sign-in method was added to your FF Beacon account",
    preheader: "A new sign-in method was linked to your FF Beacon account.",
    inner: `
    ${emailHeading("A sign-in method was added")}
    ${emailParagraph("<strong>{{ .Provider }}</strong> was linked to the FF Beacon account <strong>{{ .Email }}</strong>. You can now sign in with it.")}
    ${notYou()}`,
  },
  {
    slug: "sign-in-method-removed",
    subject: "A sign-in method was removed from your FF Beacon account",
    preheader: "A sign-in method was removed from your FF Beacon account.",
    inner: `
    ${emailHeading("A sign-in method was removed")}
    ${emailParagraph("<strong>{{ .Provider }}</strong> was disconnected from the FF Beacon account <strong>{{ .Email }}</strong>. It can no longer be used to sign in.")}
    ${notYou()}`,
  },
  {
    slug: "mfa-method-added",
    subject: "A verification method was added to your FF Beacon account",
    preheader: "A new verification method was added to your FF Beacon account.",
    inner: `
    ${emailHeading("A verification method was added")}
    ${emailParagraph("A new verification method (<strong>{{ .FactorType }}</strong>) was added to the FF Beacon account <strong>{{ .Email }}</strong>.")}
    ${notYou()}`,
  },
  {
    slug: "mfa-method-removed",
    subject: "A verification method was removed from your FF Beacon account",
    preheader: "A verification method was removed from your FF Beacon account.",
    inner: `
    ${emailHeading("A verification method was removed")}
    ${emailParagraph("A verification method (<strong>{{ .FactorType }}</strong>) was removed from the FF Beacon account <strong>{{ .Email }}</strong>.")}
    ${notYou()}`,
  },
];

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  const subjects: Record<string, string> = {};

  for (const template of TEMPLATES) {
    const { html } = buildBrandedEmail({
      title: template.subject.replace("{{ .Token }} is your", "Your"),
      preheader: template.preheader,
      innerHtml: template.inner,
      textBody: "",
    });
    const withoutYear = html.replace(/&copy; \d{4} FF Beacon/, "&copy; FF Beacon");
    if (withoutYear === html) {
      throw new Error(`${template.slug}: the copyright line was not found in the shell.`);
    }
    if (/localhost|127\.0\.0\.1/.test(withoutYear)) {
      throw new Error(`${template.slug}: a local address reached the template.`);
    }
    writeFileSync(join(OUT_DIR, `${template.slug}.html`), withoutYear, "utf8");
    subjects[template.slug] = template.subject;
  }

  writeFileSync(
    join(OUT_DIR, "subjects.json"),
    `${JSON.stringify(subjects, null, 2)}\n`,
    "utf8",
  );
  console.log(`Wrote ${TEMPLATES.length} templates to ${OUT_DIR}`);
}

main();
