import { NextResponse } from "next/server";
import { getOrder } from "@/lib/payfx/store";
import { siteBase } from "@/lib/payfx/orders";
import { receiptPage, startCardPayment } from "@/lib/payfx/inline";

export const dynamic = "force-dynamic";

/** Starts a card payment for an unpaid invoice and returns what the on-site card form needs. */
export async function POST(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const order = await getOrder(ref).catch(() => null);
  if (!order) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { via?: string };
  try {
    const r = await startCardPayment(order, body.via ?? null, siteBase(request));
    switch (r.kind) {
      case "paid": return NextResponse.json({ paid: true, receiptUrl: receiptPage(order) });
      case "expired": return NextResponse.json({ error: "This payment link has expired. Please contact us for a new one." }, { status: 410 });
      case "transfer": return NextResponse.json({ redirect: `/checkout/link/${order.ref}${order.gateway === "transfer" ? "?pay=transfer" : ""}` });
      case "unavailable": return NextResponse.json({ error: "Card payment is not available right now. Please contact us." }, { status: 503 });
      default: return NextResponse.json({ inline: r.inline, checkoutUrl: r.hostedUrl });
    }
  } catch (e) {
    console.error("[payfx] inline start failed", e);
    return NextResponse.json({ error: "Could not reach the payment gateway. Please try again." }, { status: 502 });
  }
}
