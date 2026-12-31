import { describe, expect, it } from "vitest";
import { validateSubmissionInput } from "./validate";

const check = (email: string) =>
  validateSubmissionInput({ pageKey: "contact", name: "N", email, question: "Q" }).ok;

describe("validateSubmissionInput email", () => {
  it.each(["reader@example.com", "first.last+tag@mail.example.co", "o'b?n@example.com"])(
    "takes %s",
    (email) => expect(check(email)).toBe(true),
  );

  it.each([
    "a@example.com?bcc=x%40example.com",
    "a@example.com&cc=x",
    "a@example.com,b.com",
    "a@<example.com>",
    "a@example.com#x",
    "a@example.com;x",
  ])("refuses %s", (email) => expect(check(email)).toBe(false));
});
