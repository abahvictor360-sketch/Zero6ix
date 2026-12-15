import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { envValue } from "@/lib/env";
import { confirmPayment } from "@/lib/payfx/orders";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook (optional but recommended): confirms a payment even if the
 * customer closes the page right after paying. Stripe Dashboard > Developers >
 * Webhooks > add https://<domain>/api/payfx/stripe/webhook for
 * payment_intent.succeeded, then put the signing secret in STRIPE_WEBHOOK_SECRET.
 * The payment is always re-checked with Stripe's API before it is recorded.
 */
function validSignature(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return header.split(",").filter((p) => p.startsWith("v1=")).some((p) => {
    const sig = Buffer.from(p.slice(3), "hex");
    const exp = Buffer.from(expected, "hex");
    return sig.length === exp.length && timingSafeEqual(sig, exp);
  });
}

export async function POST(request: Request) {
  const secret = envValue("STRIPE_WEBHOOK_SECRET");
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  const payload = await request.text();
  if (!validSignature(payload, request.headers.get("stripe-signature") ?? "", secret)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  const event = JSON.parse(payload) as { type?: string; data?: { object?: { id?: string; metadata?: Record<string, string> } } };
  if (event.type === "payment_intent.succeeded") {
    const pi = event.data?.object;
    const payRef = pi?.metadata?.payRef;
    if (payRef && pi?.id) await confirmPayment(payRef, pi.id).catch((e) => console.error("[payfx] stripe webhook confirm", e));
  }
  return NextResponse.json({ received: true });
}
