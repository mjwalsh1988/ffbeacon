import { NextResponse } from "next/server";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ORDER_FILES_BUCKET } from "@/lib/commerce/constants";

/**
 * GET /api/orders/[order_id]/files/[deliverable_id]
 *
 * One attachment, to its owner or an admin. The bucket is private with no client
 * policies, so this is the only way to a file: the session must own the order or
 * be an admin, a customer gets only a published and ready row, and the answer is a
 * redirect to a signed URL that lives for 60 seconds. A signed-out reader is sent
 * to sign in, before any table is read, and a read that fails says so.
 */

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/;
const NO_STORE = { "Cache-Control": "private, no-store" };

function notFound() {
  return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
}

/**
 * A person opened this in a tab, so the failure is a page and not JSON. An admin
 * reading someone else's order goes back to the admin page, since the customer
 * page only loads for the owner.
 */
function unavailable(orderId: string, asAdmin: boolean) {
  const back = asAdmin
    ? { href: `/admin/orders/${orderId}`, text: "Back to the order" }
    : { href: `/my-beacon/orders/${orderId}`, text: "Back to your order" };
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>The file could not be opened | FF Beacon</title>
</head>
<body>
<main>
<h1>The file could not be opened</h1>
<p>This is a problem on our side. Wait a moment, then try again.</p>
<p><a href="${back.href}" style="display:inline-block;padding:12px 0">${back.text}</a></p>
</main>
</body>
</html>`;
  return new NextResponse(html, {
    status: 503,
    headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ order_id: string; deliverable_id: string }> },
) {
  const { order_id: orderId, deliverable_id: deliverableId } = await params;
  if (!UUID.test(orderId) || !UUID.test(deliverableId)) return notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", `/my-beacon/orders/${orderId}`);
    return NextResponse.redirect(login, { status: 302, headers: NO_STORE });
  }

  const admin = createAdminClient();
  const [{ data: order, error: orderError }, { data: file, error: fileError }, isAdmin] =
    await Promise.all([
    admin.from("orders").select("user_id").eq("id", orderId).maybeSingle(),
    admin
      .from("order_deliverables")
      .select("kind, storage_path, status, upload_state")
      .eq("id", deliverableId)
      .eq("order_id", orderId)
      .maybeSingle(),
    getIsAdmin(supabase),
  ]);
  const asAdmin = isAdmin && order?.user_id !== user.id;
  if (orderError || fileError) {
    console.error("[orders] file read failed", orderId, (orderError ?? fileError)?.message);
    return unavailable(orderId, asAdmin);
  }
  if (!order || !file || file.kind !== "attachment" || !file.storage_path) return notFound();

  const owner = order.user_id === user.id;
  const visible = file.status === "published" && file.upload_state === "ready";
  if (!isAdmin && !(owner && visible)) return notFound();

  const { data: signed, error } = await admin.storage
    .from(ORDER_FILES_BUCKET)
    .createSignedUrl(file.storage_path, 60);
  if (error || !signed) {
    console.error("[orders] file link failed", orderId, error?.message);
    return unavailable(orderId, asAdmin);
  }

  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: NO_STORE });
}
