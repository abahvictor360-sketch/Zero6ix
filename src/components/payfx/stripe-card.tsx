"use client";
/**
 * Stripe card fields on our own page (Stripe Payment Element). The fields are
 * small secure frames served by Stripe and styled to match the page, so the card
 * number, expiry and CVC go straight to Stripe and never touch our server.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { loadStripe, type Appearance, type Stripe, type StripeElements } from "@stripe/stripe-js";
import { Loader2, Lock, X } from "lucide-react";
import { confirmOnServer } from "./inline-pay";

const loaders = new Map<string, Promise<Stripe | null>>();
export const getStripe = (pk: string) => {
  if (!loaders.has(pk)) loaders.set(pk, loadStripe(pk));
  return loaders.get(pk)!;
};

export interface CardTheme { primary: string; text?: string; background?: string }

export function stripeAppearance(t?: CardTheme | null): Appearance {
  return {
    theme: "stripe",
    variables: {
      colorPrimary: t?.primary ?? "#14532d",
      colorText: t?.text ?? "#0f172a",
      colorBackground: t?.background ?? "#ffffff",
      colorDanger: "#b91c1c",
      borderRadius: "14px",
      fontFamily: "inherit",
      spacingUnit: "4px",
    },
    rules: {
      ".Input": { border: "1px solid #cbd5e1", boxShadow: "none", padding: "12px 14px" },
      ".Input:focus": { boxShadow: `0 0 0 2px ${(t?.primary ?? "#14532d")}33`, borderColor: t?.primary ?? "#14532d" },
      ".Label": { fontWeight: "600", marginBottom: "6px" },
    },
  };
}

export interface StripeSpec { gateway: "stripe"; publishableKey: string; clientSecret: string; payRef: string; ref: string; amount: number; currency: string; email: string; name: string }

/** Result of a card payment: where to go next, or a message to show. */
export type CardResult = { receiptUrl: string } | { message: string };

async function finish(stripe: Stripe, elements: StripeElements, spec: StripeSpec): Promise<CardResult> {
  const { error, paymentIntent } = await stripe.confirmPayment({
    elements,
    clientSecret: spec.clientSecret,
    confirmParams: {
      // Only used if the bank asks for an extra check that needs its own page; the customer comes straight back.
      return_url: `${window.location.origin}/checkout/callback/${encodeURIComponent(spec.payRef)}`,
      payment_method_data: { billing_details: { name: spec.name, email: spec.email } },
    },
    redirect: "if_required",
  });
  if (error) return { message: error.message || "Your card was not charged. Please check the details and try again." };
  if (paymentIntent && (paymentIntent.status === "succeeded" || paymentIntent.status === "processing")) {
    const r = await confirmOnServer(spec.payRef, paymentIntent.id);
    if (r.paid && r.receiptUrl) return { receiptUrl: r.receiptUrl };
    return { message: "Payment received. We're confirming it now: your receipt will be emailed to you shortly. Please don't pay again." };
  }
  return { message: "The payment was not completed. Your card was not charged." };
}

export interface CardFieldsHandle {
  /** Checks the card fields; returns an error message, or null when they're complete. */
  validate(): Promise<string | null>;
  /** Charges the card for an intent created on the server. */
  pay(spec: StripeSpec): Promise<CardResult>;
}

/**
 * Card fields shown inside the checkout form before the order exists
 * (Stripe "deferred" mode): amount and currency follow the basket.
 */
export const StripeCardFields = forwardRef<CardFieldsHandle, { publishableKey: string; amount: number; currency: string; theme?: CardTheme | null }>(
  function StripeCardFields({ publishableKey, amount, currency, theme }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const stripeRef = useRef<Stripe | null>(null);
    const elementsRef = useRef<StripeElements | null>(null);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      let cancelled = false;
      getStripe(publishableKey).then((stripe) => {
        if (cancelled || !stripe || !box.current) { if (!stripe) setFailed(true); return; }
        stripeRef.current = stripe;
        const elements = stripe.elements({
          mode: "payment", amount: Math.max(amount, 100), currency,
          allowedPaymentMethodTypes: ["card"], appearance: stripeAppearance(theme),
        });
        elementsRef.current = elements;
        const el = elements.create("payment", { layout: "tabs", fields: { billingDetails: { name: "never", email: "never" } }, wallets: { applePay: "auto", googlePay: "auto" } });
        el.on("ready", () => setReady(true));
        el.mount(box.current);
      }).catch(() => setFailed(true));
      return () => { cancelled = true; elementsRef.current?.getElement("payment")?.destroy(); elementsRef.current = null; };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [publishableKey]);

    // Keep the amount shown to the card network in step with the basket.
    useEffect(() => { if (amount > 0) elementsRef.current?.update({ amount, currency }); }, [amount, currency]);

    useImperativeHandle(ref, () => ({
      async validate() {
        if (!elementsRef.current) return "The card form is still loading. Please wait a moment.";
        const { error } = await elementsRef.current.submit();
        return error ? (error.message || "Please check your card details.") : null;
      },
      async pay(spec) {
        if (!stripeRef.current || !elementsRef.current) return { message: "The card form is not ready. Please try again." };
        return finish(stripeRef.current, elementsRef.current, spec);
      },
    }), []);

    return (
      <div>
        {!ready && !failed && <p className="flex items-center gap-2 py-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading secure card form…</p>}
        {failed && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">The card form could not load. Check your connection and refresh the page.</p>}
        <div ref={box} />
      </div>
    );
  },
);

/**
 * A pop-up with card fields for paying an existing invoice or payment link
 * (the intent already exists, so the form opens with it).
 */
export function StripePayDialog({ spec, total, theme, onClose }: { spec: StripeSpec; total: string; theme?: CardTheme | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stripeRef = useRef<Stripe | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    let cancelled = false;
    getStripe(spec.publishableKey).then((stripe) => {
      if (cancelled || !stripe || !box.current) return;
      stripeRef.current = stripe;
      const elements = stripe.elements({ clientSecret: spec.clientSecret, appearance: stripeAppearance(theme) });
      elementsRef.current = elements;
      const el = elements.create("payment", { layout: "tabs", fields: { billingDetails: { name: "never", email: "never" } } });
      el.on("ready", () => setReady(true));
      el.mount(box.current);
    });
    return () => { cancelled = true; elementsRef.current?.getElement("payment")?.destroy(); };
  }, [spec, theme]);

  async function pay() {
    if (!stripeRef.current || !elementsRef.current) return;
    setBusy(true); setMsg(null);
    const { error } = await elementsRef.current.submit();
    if (error) { setMsg(error.message || "Please check your card details."); setBusy(false); return; }
    const r = await finish(stripeRef.current, elementsRef.current, spec);
    if ("receiptUrl" in r) { window.location.href = r.receiptUrl; return; }
    setMsg(r.message); setBusy(false);
  }

  return (
    <dialog ref={dialog} onCancel={(e) => { if (busy) e.preventDefault(); else onClose(); }} className="w-[min(94vw,480px)] rounded-3xl p-0 backdrop:bg-black/60">
      <div className="space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Pay {total} by card</h2>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {!ready && <p className="flex items-center gap-2 py-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading secure card form…</p>}
        <div ref={box} />
        {msg && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{msg}</p>}
        <button type="button" onClick={pay} disabled={!ready || busy} className="btn btn-dark btn-lg w-full" style={theme ? { backgroundColor: theme.primary, color: "#fff" } : undefined}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Processing payment…</> : <><Lock className="h-4 w-4" /> Pay {total}</>}
        </button>
        <p className="text-center text-xs text-slate-500">Your card details are encrypted and never stored on our servers.</p>
      </div>
    </dialog>
  );
}
