/**
 * The two emails fired when a visitor submits a community question from the
 * Signal Guide:
 *   1. buildAskerConfirmationEmail  -> to the visitor (only if they gave an email)
 *   2. buildAdminNotificationEmail  -> to the FF Beacon team
 *
 * Both reuse the branded light shell in ./layout.
 *
 * The visitor's confirmation goes to an address nobody has proved is theirs, so
 * it repeats nothing they typed: no name and no message.
 */

import { guidePageTitle } from "@/lib/guide/registry";
import type { FormKind } from "@/lib/guide/form-kind";
import {
  EMAIL_DISCORD_URL,
  buildBrandedEmail,
  emailButton,
  emailHeading,
  emailParagraph,
  emailQuoteCard,
  EMAIL_COLORS,
  esc,
} from "./layout";

export type SubmissionEmailData = {
  name: string;
  email: string | null;
  question: string;
  pageKey: string;
  /** Which form sent it. Null (not recorded) is worded as a message. */
  kind: FormKind | null;
};

/**
 * The pages that carry a contact form as well as the guide's question form.
 * The forms share the intake (components/contact-panel.tsx), but what arrives is a
 * bug report, a privacy request or a hello, and telling that sender their
 * "question" will be answered in a public knowledge base is wrong on every
 * count. This says only where a contact form is; which form was used is the
 * submission's kind.
 */
const CONTACT_PAGE_KEYS: ReadonlySet<string> = new Set(["contact", "about", "author"]);

/** True when the page has a contact form. */
export function isContactPage(pageKey: string): boolean {
  return CONTACT_PAGE_KEYS.has(pageKey);
}

/** Confirmation to someone who wrote through a contact form. */
function buildMessageConfirmationEmail(data: SubmissionEmailData) {
  const pageTitle = guidePageTitle(data.pageKey);
  const promise =
    "Michael builds the site and reads this inbox himself. Because you left your email, the reply comes to this address.";
  const inner = `
    ${emailHeading("Thanks. We got your message.")}
    ${emailParagraph(promise)}
    ${emailQuoteCard([{ label: "Sent from", value: pageTitle }])}
    ${emailParagraph(
      `Have something to add? Reply to this email. For a lineup or trade question, the fastest answer is on <a href="${EMAIL_DISCORD_URL}" target="_blank" style="color:${EMAIL_COLORS.link};font-weight:bold;text-decoration:none;">Discord</a>.`,
    )}`;

  const text = `Thanks. We got your message.

${promise}

Sent from: ${pageTitle}

Have something to add? Reply to this email. For a lineup or trade question, the fastest answer is on Discord: ${EMAIL_DISCORD_URL}`;

  return buildBrandedEmail({
    title: "We received your message",
    preheader: "We got your message, and a person will read it.",
    innerHtml: inner,
    textBody: text,
  });
}

/** Confirmation to the asker. Only call when data.email is present. */
export function buildAskerConfirmationEmail(data: SubmissionEmailData) {
  if (data.kind !== "question") return buildMessageConfirmationEmail(data);
  const pageTitle = guidePageTitle(data.pageKey);
  const inner = `
    ${emailHeading("Thanks. We got your question.")}
    ${emailParagraph("We read every question. If we publish an answer, we will email it to you.")}
    ${emailQuoteCard([{ label: "Page", value: pageTitle }])}
    ${emailParagraph(
      `Need a hand sooner? Reply to this email or join us on <a href="${EMAIL_DISCORD_URL}" target="_blank" style="color:${EMAIL_COLORS.link};font-weight:bold;text-decoration:none;">Discord</a>.`,
    )}`;

  const text = `Thanks. We got your question.

We read every question. If we publish an answer, we will email it to you.

Page: ${pageTitle}

Need a hand sooner? Reply to this email or join us on Discord: ${EMAIL_DISCORD_URL}`;

  return buildBrandedEmail({
    title: "We received your question",
    preheader: "We got your question. If we publish an answer, we will email it to you.",
    innerHtml: inner,
    textBody: text,
  });
}

/**
 * The published answer, sent once to someone who asked a guide question and left
 * an address. The address is unproved, so this carries only what the owner wrote
 * in the answer: no name, and not the question, which starts as the visitor's
 * own text.
 */
export function buildPublishedAnswerEmail(data: {
  answer: string;
  pageTitle: string;
  onEveryPage: boolean;
}) {
  const lead = `You asked a question through the guide on FF Beacon, and we have published an answer.`;
  const where = data.onEveryPage
    ? "The answer is also in the guide on every page of FF Beacon."
    : `The answer is also in the guide on the ${data.pageTitle} page of FF Beacon.`;
  const inner = `
    ${emailHeading("Your question has an answer")}
    ${emailParagraph(lead)}
    ${emailParagraph(esc(data.answer).replace(/\r?\n/g, "<br />"))}
    ${emailParagraph(esc(where))}
    ${emailParagraph("Have a follow-up? Reply to this email.")}`;

  const text = `Your question has an answer

${lead}

${data.answer}

${where}

Have a follow-up? Reply to this email.`;

  return buildBrandedEmail({
    title: "Your question has an answer",
    preheader: "We published an answer to the question you sent.",
    innerHtml: inner,
    textBody: text,
  });
}

/** Notification to the FF Beacon team with a one-click review link. */
export function buildAdminNotificationEmail(data: SubmissionEmailData & { reviewUrl: string }) {
  const pageTitle = guidePageTitle(data.pageKey);
  const message = data.kind !== "question";
  const heading = message ? "New contact message" : "New community question";
  const lead = message
    ? `Someone wrote through the contact form on the ${pageTitle} page.`
    : "Someone could not find what they needed in the Signal Guide and submitted a question for review.";
  const bodyLabel = message ? "Message" : "Question";
  const nextStep = message
    ? "Open the list to reply by email or mark it as handled:"
    : "Open it in the admin queue to answer it or dismiss it:";
  const inner = `
    ${emailHeading(heading)}
    ${emailParagraph(lead)}
    ${emailQuoteCard([
      { label: "From", value: data.name },
      { label: "Email", value: data.email ?? "Not provided (no reply expected)" },
      { label: "Page", value: pageTitle },
      { label: bodyLabel, value: data.question },
    ])}
    ${emailParagraph(nextStep)}
    ${emailButton(message ? "Review this message" : "Review this question", data.reviewUrl)}`;

  const text = `${heading}

${lead}

From: ${data.name}
Email: ${data.email ?? "Not provided (no reply expected)"}
Page: ${pageTitle}
${bodyLabel}: ${data.question}

Review it here: ${data.reviewUrl}`;

  return buildBrandedEmail({
    title: heading,
    preheader: message
      ? `${data.name} sent a message from ${pageTitle}.`
      : `${data.name} asked a question on ${pageTitle}.`,
    innerHtml: inner,
    textBody: text,
  });
}
