import { NextResponse } from "next/server";
import { GATEWAYS, usableGateways } from "@/lib/payfx/gateways";
import { getOrder, linkExpired, updateOrder } from "@/lib/payfx/store";
import { confirmPayment, siteBase } from "@/lib/payfx/orders";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Opens the gateway's checkout for an unpaid invoice. ?via=paystack|flutterwave
 * lets the customer choose (e.g. on a payment link); otherwise the invoice's own gateway is used.
 */
export async function GET(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const base = siteBase(request);
  let order = await getOrder(ref).catch(() => null);
  if (!order) return new NextResponse("Invoice not found", { status: 404 });
  const invoice = `${base}/checkout/invoice/${order.ref}`;
  if (order.status === "paid") return NextResponse.redirect(invoice);
  if (linkExpired(order)) return NextResponse.redirect(`${base}/checkout/link/${order.ref}`);
  if (order.gateway === "invoice_link") return NextResponse.redirect(`${base}/checkout/link/${order.ref}`);
  const via = new URL(request.url).searchParams.get("via");
  try {
    // The previous attempt may have gone through after all (checked with the gateway it used).
    order = (await confirmPayment(order.payRef).catch(() => null)) ?? order;
    if (order.status === "paid") return NextResponse.redirect(invoice);
    // Use the gateway the customer picked, or move off a gateway that has been switched off.
    const usable = await usableGateways(order.currency);
    const wanted = via === "stripe" || via === "paystack" || via === "flutterwave" ? via : order.gateway;
    const next = wanted !== "transfer" && wanted !== "invoice_link" && usable.includes(wanted) ? wanted : order.gateway === "transfer" ? "transfer" : (usable[0] ?? null);
    if (!next) return NextResponse.redirect(`${base}/checkout/link/${order.ref}${order.currency === "NGN" ? "?pay=transfer" : ""}`);
    if (next !== order.gateway) order = (await updateOrder(order.ref, { gateway: next })) ?? order;
    // Bank transfer orders: show the account details and receipt upload.
    if (order.gateway === "transfer") return NextResponse.redirect(`${base}/checkout/link/${order.ref}?pay=transfer`);
    // Stripe's card form lives on the payment page itself.
    if (order.gateway === "stripe") return NextResponse.redirect(`${base}/checkout/link/${order.ref}`);
    const attempts = (order.attempts ?? 0) + 1;
    order = (await updateOrder(order.ref, { attempts, payRef: `${order.ref}-R${attempts}` }))!;
    const callback = `${base}/checkout/callback/${order.payRef}`; // returns to the invoice or payment-link page
    const url = order.gateway === "paystack"
      ? await GATEWAYS.paystack.initialize(order, callback)
      : await GATEWAYS.flutterwave.initialize(order, callback, site.name);
    return NextResponse.redirect(url);
  } catch (e) {
    console.error("[payfx] retry failed", e);
    return new NextResponse("Could not reach the payment gateway. Please try again later.", { status: 502 });
  }
}
