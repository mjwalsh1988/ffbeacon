/**
 * POST /api/client-errors: record an error a reader's browser reported.
 *
 * Open to guests, so in order: same origin, size and exact shape, a suspension
 * check, rate limit slots for the caller's network (10 minutes and a day) and
 * one for the whole site, then the insert. Errors that are not ours spend a
 * site-wide budget of their own. The answer is 204 whatever happened, so a
 * caller learns nothing. The owner is emailed after the response
 * (lib/client-errors/alert.ts).
 *
 * No user id, email or cookie is stored. The IP is kept only as a salted hash
 * made for this table, which matches no other record.
 */

import { after } from "next/server";
import { z } from "zod";
import { suspendedJson } from "@/lib/account-tracking/reader-access";
import { maybeEmailClientError, sendDailyLimitNotice } from "@/lib/client-errors/alert";
import {
  capMessage,
  capStack,
  classifyNoise,
  DESCRIPTOR_PATTERN,
  isHydrationMessage,
  isOutsideScript,
  REPORT_CAPS,
  scrubText,
  TAG_PATTERN,
} from "@/lib/client-errors/diagnostics";
import { isSameOrigin } from "@/lib/http-origin";
import { hashClientIp } from "@/lib/rate-limit-actor";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient } from "@/lib/supabase/server";

const tags = z
  .array(z.string().max(REPORT_CAPS.tag).regex(TAG_PATTERN))
  .max(REPORT_CAPS.listItems);

/** An element as its tag and class names. The pattern admits no space, so no sentence. */
const descriptor = z.string().min(1).max(REPORT_CAPS.descriptor).regex(DESCRIPTOR_PATTERN);
const descriptors = z.array(descriptor).max(REPORT_CAPS.descriptorItems);

const reportSchema = z.strictObject({
  kind: z.enum(["error", "rejection"]),
  message: z.string().min(1).max(REPORT_CAPS.message),
  stack: z.string().max(REPORT_CAPS.stack),
  path: z.string().max(REPORT_CAPS.path).regex(/^\/[^?#\s]*$/),
  extension: z.strictObject({
    detected: z.boolean(),
    ids: z
      .array(z.string().max(REPORT_CAPS.extensionId).regex(/^[a-z0-9-]+$/i))
      .max(REPORT_CAPS.listItems),
  }),
  htmlTags: tags,
  bodyTags: tags,
  foreignScripts: z.number().int().min(0).max(1000),
  viewportWidth: z.number().int().min(0).max(100_000),
  msSinceStart: z.number().int().min(0).max(86_400_000),
  // Optional: a browser still running the script of an earlier deploy sends neither.
  rebuilt: z
    .strictObject({
      where: descriptors,
      server: descriptors,
      browser: descriptors,
      difference: z
        .strictObject({ path: descriptors, server: descriptor, browser: descriptor })
        .nullable(),
    })
    .nullable()
    .optional(),
  translated: z.boolean().optional(),
});

const done = () => new Response(null, { status: 204 });

export async function POST(req: Request): Promise<Response> {
  try {
    const site = req.headers.get("sec-fetch-site");
    if ((site && site !== "same-origin") || !isSameOrigin(req)) return done();

    if (Number(req.headers.get("content-length") ?? "0") > REPORT_CAPS.bodyBytes) return done();
    const body = await req.text();
    if (Buffer.byteLength(body) > REPORT_CAPS.bodyBytes) return done();
    const parsed = reportSchema.safeParse(JSON.parse(body));
    if (!parsed.success) return done();
    const report = parsed.data;

    // A suspended session records nothing, refused before any claim.
    if (await suspendedJson()) return done();

    // Scrubbed again here: the browser's own scrubbing is not to be trusted.
    const message = capMessage(report.message);
    const stack = capStack(report.stack);
    const path = scrubText(report.path);
    const kind = isHydrationMessage(message) ? "hydration" : report.kind;
    const noise = classifyNoise(message, stack);
    // Kept for a hydration error only: nothing else rebuilds part of the page.
    const rebuilt = kind === "hydration" ? (report.rebuilt ?? null) : null;
    const translated = report.translated === true;

    const ipHash = hashClientIp(req, "client-error");
    const fromNetwork =
      (await claimRateLimitSlot({
        bucket: "client-errors",
        sharedKey: `ip:${ipHash}`,
        max: 10,
        windowSeconds: 600,
      })) &&
      (await claimRateLimitSlot({
        bucket: "client-errors-day",
        sharedKey: `ip:${ipHash}`,
        max: 30,
        windowSeconds: 86_400,
      }));
    if (!fromNetwork) return done();
    const siteWide = await claimRateLimitSlot({
      bucket: noise ? "client-errors-noise" : "client-errors-all",
      sharedKey: "all",
      max: 1000,
      windowSeconds: 86_400,
    });
    if (!siteWide) {
      console.warn(`[client-errors] site-wide daily cap reached${noise ? " for noise" : ""}`);
      if (!noise) after(() => sendDailyLimitNotice(createAdminClient()));
      return done();
    }
    const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 300);

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("client_error_reports")
      .insert({
        kind,
        message,
        path,
        noise,
        user_agent: userAgent,
        ip_hash: ipHash,
        deployment_id:
          process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? null,
        details: {
          stack,
          extensionDetected: report.extension.detected,
          extensionIds: report.extension.ids,
          htmlTags: report.htmlTags,
          bodyTags: report.bodyTags,
          foreignScripts: report.foreignScripts,
          viewportWidth: report.viewportWidth,
          msSinceStart: report.msSinceStart,
          rebuilt,
          translated,
        },
      })
      .select("id, created_at")
      .single();
    if (error || !data) {
      console.error("[client-errors] insert failed", error?.message);
      return done();
    }

    if (!noise) {
      after(async () => {
        await maybeEmailClientError(admin, {
          id: data.id,
          kind,
          message,
          path,
          occurredAt: data.created_at,
          extensionDetected: report.extension.detected,
          extensionIds: report.extension.ids,
          unexpectedTags: [...report.htmlTags, ...report.bodyTags],
          rebuilt,
          translated,
          userAgent,
          ipHash,
          outsideScript: isOutsideScript(stack, new URL(req.url).host),
        });
      });
    }
    return done();
  } catch (err) {
    console.warn("[client-errors] dropped:", err instanceof Error ? err.message : String(err));
    return done();
  }
}
