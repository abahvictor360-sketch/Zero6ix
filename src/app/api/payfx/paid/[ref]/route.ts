import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getOrder, linkExpired, updateOrder, type TransferReceipt } from "@/lib/payfx/store";
import { RECEIPT_MAX_BYTES, storeReceipt } from "@/lib/payfx/transfer";
import { adminEmails } from "@/lib/payfx/admin-auth";
import { money } from "@/lib/payfx/catalog";
import { validateFile, UploadError } from "@/lib/storage";
import { sendEmail } from "@/lib/email";
import { publicSiteUrl } from "@/lib/payfx/site-url";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Per-instance throttle: 10 reports per IP per hour.
const hits = new Map<string, number[]>();
function allowed(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length <= 10;
}

/**
 * The customer says they've paid an invoice-link order. Optional: a payment
 * reference, a note and a screenshot of the payment. An admin then approves it
 * in /checkout-admin, which marks the order paid and emails the receipts.
 */
export async function POST(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowed(ip)) return NextResponse.json({ error: "Too many attempts. Please wait a while or contact us." }, { status: 429 });

  const order = await getOrder(ref).catch(() => null);
  if (!order) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  if (order.gateway !== "invoice_link") return NextResponse.json({ error: "This invoice is not paid by invoice link." }, { status: 400 });
  if (order.status === "paid") return NextResponse.json({ ok: true, paid: true, message: "This invoice is already paid. Your receipt has been emailed to you." });
  if (linkExpired(order)) return NextResponse.json({ error: "This payment link has expired. Please contact us." }, { status: 410 });
  if ((order.transfer?.reports?.length ?? 0) >= 10) return NextResponse.json({ error: "We already have your message. We'll confirm your payment shortly." }, { status: 429 });

  const form = await request.formData().catch(() => null);
  const reference = String(form?.get("reference") ?? "").trim().slice(0, 120);
  const note = String(form?.get("note") ?? "").trim().slice(0, 500);
  const file = form?.get("proof");

  const at = new Date().toISOString();
  let receipt: TransferReceipt | null = null;
  if (file instanceof File && file.size) {
    if ((order.transfer?.receipts?.length ?? 0) >= 5) return NextResponse.json({ error: "We already have several screenshots for this invoice. Please contact us." }, { status: 429 });
    let checked;
    try {
      checked = await validateFile(file, RECEIPT_MAX_BYTES);
    } catch (e) {
      return NextResponse.json({ error: e instanceof UploadError ? e.message : "That file can't be used." }, { status: 400 });
    }
    const path = `${order.ref}/${at.replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}.${checked.sig.ext}`;
    try {
      await storeReceipt(path, checked.bytes, checked.sig.mime);
    } catch (e) {
      console.error("[payfx] payment screenshot upload failed", e);
      return NextResponse.json({ error: "We couldn't save your screenshot. Try again, or send the form without it." }, { status: 502 });
    }
    receipt = { path, name: checked.name, mime: checked.sig.mime, size: file.size, uploadedAt: at, note: note || undefined };
  }

  const prev = order.transfer ?? { status: "awaiting_receipt" as const, receipts: [] };
  await updateOrder(order.ref, {
    transfer: {
      ...prev,
      status: "submitted",
      rejectedReason: undefined,
      receipts: receipt ? [...(prev.receipts ?? []), receipt] : prev.receipts ?? [],
      reports: [...(prev.reports ?? []), { at, reference: reference || undefined, note: note || undefined }],
    },
  });

  const base = await publicSiteUrl();
  const total = money(order.total, order.currency);
  const services = order.items.map((l) => l.name + (l.subtitle ? ` (${l.subtitle})` : "")).join(", ");
  const ops = [...new Set([...adminEmails(), (process.env.CONTACT_FORM_TO ?? "").trim()].filter(Boolean))];
  await Promise.allSettled([
    sendEmail({
      to: ops,
      subject: `Payment to approve: ${order.invoiceNumber} (${total})`,
      heading: "A customer says they've paid",
      paragraphs: [
        `${order.customer.name} (${order.customer.email}) says they paid ${total} for ${services} (invoice ${order.invoiceNumber}) on the Stripe invoice link.`,
        ...(reference ? [`Payment reference: ${reference}`] : []),
        ...(note ? [`Note: ${note}`] : []),
        ...(receipt ? ["They attached a screenshot of the payment."] : []),
        "Check the invoice in your Stripe dashboard, then approve it in the admin. Approving marks the order paid and emails the customer a receipt for each service.",
      ],
      cta: { label: "Review and approve", url: `${base}/checkout-admin/orders/${order.ref}` },
    }),
    sendEmail({
      to: order.customer.email,
      subject: `Thanks, we got your payment notice for ${order.invoiceNumber}`,
      heading: `Thanks, ${order.customer.name.split(" ")[0] || "there"}`,
      paragraphs: [
        `We got your message that you paid ${total} for ${services}.`,
        "We'll confirm your payment shortly and email your receipt as soon as it's approved.",
      ],
      cta: { label: "View your invoice", url: `${base}/checkout/link/${order.ref}` },
    }),
  ]);

  return NextResponse.json({ ok: true, message: `Thanks! We'll confirm your payment and email your receipt to ${order.customer.email}.` });
}
