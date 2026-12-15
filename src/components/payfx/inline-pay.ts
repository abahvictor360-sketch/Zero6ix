"use client";
/**
 * Opens Paystack's or Flutterwave's card form as a secure pop-up on our own page,
 * so the customer never leaves the website. The card details are typed into the
 * gateway's form (served by the gateway) and go straight to the gateway.
 */
type Spec =
  | { gateway: "paystack"; accessCode: string; payRef: string; ref: string }
  | {
      gateway: "flutterwave"; publicKey: string; payRef: string; ref: string;
      amount: number; currency: string;
      customer: { email: string; name: string; phone_number?: string };
      title: string; description: string;
    };
export type InlineSpec = Spec;

export type InlineOutcome = { ok: true; transactionId?: string } | { ok: false; reason: "closed" | "load" | "error"; message?: string };

const SCRIPTS = { paystack: "https://js.paystack.co/v2/inline.js", flutterwave: "https://checkout.flutterwave.com/v3.js" };
const loading: Record<string, Promise<void> | undefined> = {};

function loadScript(src: string) {
  if (loading[src]) return loading[src]!;
  loading[src] = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading[src] = undefined; s.remove(); reject(new Error("load")); };
    document.head.appendChild(s);
  });
  return loading[src]!;
}

/** Load the gateway's script early (e.g. when the customer picks a gateway). */
export function preloadGateway(g: string) {
  if (g === "paystack" || g === "flutterwave") loadScript(SCRIPTS[g]).catch(() => {});
}

export async function openCardForm(spec: Spec): Promise<InlineOutcome> {
  try { await loadScript(SCRIPTS[spec.gateway]); } catch { return { ok: false, reason: "load" }; }
  const w = window as unknown as Record<string, unknown>;
  return new Promise<InlineOutcome>((resolve) => {
    let done = false;
    const finish = (o: InlineOutcome) => { if (!done) { done = true; resolve(o); } };
    try {
      if (spec.gateway === "paystack") {
        const Pop = w.PaystackPop as (new () => { resumeTransaction: (code: string, cb: Record<string, unknown>) => void }) | undefined;
        if (!Pop) return finish({ ok: false, reason: "load" });
        new Pop().resumeTransaction(spec.accessCode, {
          onSuccess: (t: { reference?: string; id?: string | number }) => finish({ ok: true, transactionId: t?.id != null ? String(t.id) : undefined }),
          onCancel: () => finish({ ok: false, reason: "closed" }),
          onError: (e: { message?: string }) => finish({ ok: false, reason: "error", message: e?.message }),
        });
      } else {
        const FW = w.FlutterwaveCheckout as ((o: Record<string, unknown>) => { close?: () => void }) | undefined;
        if (!FW) return finish({ ok: false, reason: "load" });
        const modal: { close?: () => void } | undefined = FW({
          public_key: spec.publicKey,
          tx_ref: spec.payRef,
          amount: spec.amount,
          currency: spec.currency,
          payment_options: "card, banktransfer, ussd",
          customer: spec.customer,
          customizations: { title: spec.title, description: spec.description },
          callback: (d: { status?: string; transaction_id?: number | string }) => {
            const ok = d?.status === "successful" || d?.status === "completed";
            setTimeout(() => modal?.close?.(), 300);
            finish(ok ? { ok: true, transactionId: d?.transaction_id != null ? String(d.transaction_id) : undefined } : { ok: false, reason: "error", message: "The payment was not completed." });
          },
          onclose: () => finish({ ok: false, reason: "closed" }),
        });
      }
    } catch {
      finish({ ok: false, reason: "load" });
    }
  });
}

/** Ask our server to check the payment with the gateway (a few tries: gateways can lag a second or two). */
export async function confirmOnServer(payRef: string, transactionId?: string) {
  let last: { paid: boolean; receiptUrl?: string; error?: string } = { paid: false };
  for (let i = 0; i < 5; i++) {
    const res = await fetch("/api/payfx/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payRef, transactionId }) }).catch(() => null);
    last = res ? await res.json().catch(() => ({ paid: false })) : { paid: false };
    if (last.paid) return last;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return last;
}

/**
 * Full flow: open the card form, then confirm on the server. Returns where to send
 * the customer (their receipt page), or a message to show.
 */
export async function payOnSite(spec: Spec, hostedUrl: string | null, onStage?: (s: "form" | "confirming") => void):
  Promise<{ receiptUrl: string } | { message: string } | { cancelled: true } | { redirected: true }> {
  onStage?.("form");
  const out = await openCardForm(spec);
  if (!out.ok) {
    if (out.reason === "load" && hostedUrl) { window.location.href = hostedUrl; return { redirected: true }; }
    if (out.reason === "closed") {
      // The customer may have closed the form right after paying: check once.
      const r = await fetch("/api/payfx/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payRef: spec.payRef }) }).then((x) => x.json()).catch(() => null);
      if (r?.paid) return { receiptUrl: r.receiptUrl };
      return { cancelled: true };
    }
    return { message: out.message || "The payment did not go through. No money was taken; please try again." };
  }
  onStage?.("confirming");
  const r = await confirmOnServer(spec.payRef, out.transactionId);
  if (r.paid && r.receiptUrl) return { receiptUrl: r.receiptUrl };
  return { message: "We're still confirming your payment with the bank. Your receipt will appear on your invoice and be emailed to you as soon as it's confirmed. Please don't pay again." };
}
