import { NextResponse } from "next/server";
import { baseRef, confirmPayment } from "@/lib/payfx/orders";
import { getOrder } from "@/lib/payfx/store";
import { receiptPage } from "@/lib/payfx/inline";

export const dynamic = "force-dynamic";

/**
 * Called by the on-site card form when the gateway reports success. We never
 * trust the browser: the payment is re-checked with the gateway by reference,
 * and only then is the order marked paid and the receipts generated and emailed.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { payRef?: string; transactionId?: string | number };
  const payRef = String(body.payRef ?? "").slice(0, 80);
  if (!payRef) return NextResponse.json({ error: "Missing reference." }, { status: 400 });
  const tx = body.transactionId != null ? String(body.transactionId).slice(0, 40) : undefined;
  let order = null;
  try {
    order = await confirmPayment(payRef, tx);
  } catch (e) {
    console.error("[payfx] inline confirm failed", e);
    order = await getOrder(baseRef(payRef)).catch(() => null);
  }
  if (!order) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  return NextResponse.json({
    paid: order.status === "paid",
    receiptUrl: receiptPage(order),
    invoiceNumber: order.invoiceNumber,
  });
}
