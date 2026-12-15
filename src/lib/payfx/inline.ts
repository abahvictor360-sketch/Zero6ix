import "server-only";
import { GATEWAYS, minorUnits, usableGateways, type GatewayId } from "./gateways";
import { linkExpired, updateOrder, type PayfxOrder } from "./store";
import { confirmPayment } from "./orders";
import { site } from "@/lib/site";

/**
 * What the browser needs to open the gateway's card form ON OUR PAGE (a secure
 * pop-up served by the gateway), so the customer never leaves the website.
 * Card numbers go straight from that form to Paystack/Flutterwave; they never
 * touch our server, which keeps us out of PCI card-data scope.
 */
export type InlineSpec =
  | { gateway: "stripe"; publishableKey: string; clientSecret: string; payRef: string; ref: string; amount: number; currency: string; email: string; name: string }
  | { gateway: "paystack"; accessCode: string; payRef: string; ref: string }
  | {
      gateway: "flutterwave"; publicKey: string; payRef: string; ref: string;
      amount: number; currency: string;
      customer: { email: string; name: string; phone_number?: string };
      title: string; description: string;
    };

export type StartResult =
  | { kind: "paid" }
  | { kind: "expired" }
  | { kind: "transfer" }
  | { kind: "unavailable" }
  /** Inline form, with the hosted page as a fallback if the pop-up can't load. */
  | { kind: "card"; inline: InlineSpec | null; hostedUrl: string | null };

/** Prepares a new card attempt for an unpaid order (new payment reference each time). */
export async function startCardPayment(order: PayfxOrder, via: string | null, base: string): Promise<StartResult> {
  if (order.status === "paid") return { kind: "paid" };
  if (linkExpired(order)) return { kind: "expired" };
  // The previous attempt may have gone through after all.
  order = (await confirmPayment(order.payRef).catch(() => null)) ?? order;
  if (order.status === "paid") return { kind: "paid" };
  // Invoice-link orders are paid on their invoice link (shown on the payment page).
  if (order.gateway === "invoice_link") return { kind: "transfer" };

  const usable = await usableGateways(order.currency);
  const isCard = (v: string | null): v is GatewayId => v === "stripe" || v === "paystack" || v === "flutterwave";
  const wanted = isCard(via) ? via : order.gateway;
  const next: GatewayId | "transfer" | null = wanted !== "transfer" && usable.includes(wanted)
    ? wanted : order.gateway === "transfer" && !isCard(via) ? "transfer" : (usable[0] ?? null);
  if (!next) return { kind: "unavailable" };
  if (next === "transfer") return { kind: "transfer" };

  const attempts = (order.attempts ?? 0) + 1;
  order = (await updateOrder(order.ref, { gateway: next, attempts, payRef: `${order.ref}-R${attempts}` }))!;
  return cardSpec(order, base);
}

/** Inline spec (and hosted fallback) for an order whose gateway and payRef are already set. */
export async function cardSpec(order: PayfxOrder, base: string): Promise<StartResult> {
  const callback = `${base}/checkout/callback/${order.payRef}`;
  if (order.gateway === "stripe") {
    // Card fields are part of our page; there is no hosted page to fall back to.
    const pi = await GATEWAYS.stripe.createIntent(order, site.name);
    await updateOrder(order.ref, { stripeIntent: pi.id });
    return {
      kind: "card", hostedUrl: null,
      inline: {
        gateway: "stripe", publishableKey: GATEWAYS.stripe.publishableKey(), clientSecret: pi.clientSecret,
        payRef: order.payRef, ref: order.ref, amount: minorUnits(order.total), currency: order.currency.toLowerCase(),
        email: order.customer.email, name: order.customer.name,
      },
    };
  }
  if (order.gateway === "paystack") {
    const { url, accessCode } = await GATEWAYS.paystack.start(order, callback);
    return { kind: "card", hostedUrl: url, inline: accessCode ? { gateway: "paystack", accessCode, payRef: order.payRef, ref: order.ref } : null };
  }
  const publicKey = GATEWAYS.flutterwave.publicKey();
  if (publicKey) {
    // No API call needed: the pop-up creates the charge with our public key and this reference.
    return {
      kind: "card",
      hostedUrl: `${base}/checkout/pay/${order.ref}?via=flutterwave`,
      inline: {
        gateway: "flutterwave", publicKey, payRef: order.payRef, ref: order.ref,
        amount: order.total, currency: order.currency,
        customer: { email: order.customer.email, name: order.customer.name, ...(order.customer.phone ? { phone_number: order.customer.phone } : {}) },
        title: site.name,
        description: `${order.items.map((l) => l.name + (l.subtitle ? ` (${l.subtitle})` : "")).join(", ").slice(0, 120)} · Invoice ${order.invoiceNumber}`,
      },
    };
  }
  // No public key set: fall back to Flutterwave's hosted page.
  return { kind: "card", inline: null, hostedUrl: await GATEWAYS.flutterwave.initialize(order, callback, site.name) };
}

/** Where the customer sees their receipts after paying. */
export const receiptPage = (order: PayfxOrder) => `/checkout/${order.link ? "link" : "invoice"}/${order.ref}?paid=1`;
