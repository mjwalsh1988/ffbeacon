import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { EMAIL_LINK_COOKIE, EMAIL_LINK_NEXT_COOKIE } from "@/lib/auth/email-link";
import { GET } from "./route";

const createClient = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

const TOKEN = "0123456789abcdef".repeat(3) + "01234567";
const ASKED = encodeURIComponent("https://ffbeacon.com/auth/callback?next=%2Ftools");

function visit(query: string, headers: Record<string, string> = {}) {
  return GET(new NextRequest(`https://ffbeacon.com/auth/callback/email${query}`, { headers }));
}

describe("/auth/callback/email", () => {
  it("moves the token and return path into httpOnly cookies without spending the token", async () => {
    const response = await visit(`?token_hash=${TOKEN}&type=email&redirect_to=${ASKED}`);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/auth/callback/confirm");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.cookies.get(EMAIL_LINK_COOKIE)).toMatchObject({
      value: `email.${TOKEN}`,
      httpOnly: true,
      sameSite: "lax",
      path: "/auth/callback/confirm",
      maxAge: 3600,
    });
    expect(response.cookies.get(EMAIL_LINK_NEXT_COOKIE)?.value).toBe("/tools");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("sets no cookie for a request that is not a page navigation", async () => {
    for (const mode of ["no-cors", "cors", "same-origin"]) {
      const response = await visit(`?token_hash=${TOKEN}&type=email`, { "sec-fetch-mode": mode });
      expect(response.cookies.getAll(), mode).toEqual([]);
    }
  });

  it("stores nothing for a bad token or type, and always goes to the same page", async () => {
    for (const query of [
      "",
      "?token_hash=short&type=email",
      `?token_hash=${TOKEN}&type=recovery`,
      `?token_hash=${TOKEN}&redirect_to=${ASKED}`,
    ]) {
      const response = await visit(query);
      expect(response.headers.get("location")).toBe("https://ffbeacon.com/auth/callback/confirm");
      expect(response.cookies.get(EMAIL_LINK_COOKIE)).toMatchObject({ value: "", maxAge: 0 });
      expect(response.cookies.get(EMAIL_LINK_NEXT_COOKIE)).toMatchObject({ value: "", maxAge: 0 });
    }
  });
});
