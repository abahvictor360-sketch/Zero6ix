"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { payOnSite, preloadGateway, type InlineSpec } from "./inline-pay";
import { StripePayDialog, type StripeSpec } from "./stripe-card";

/** "Pay now" that opens the card form on this page instead of leaving the website. */
export function InlinePayButton({ orderRef, via, className, style, children, totalLabel = "" }: {
  orderRef: string; via?: string; className?: string; style?: React.CSSProperties; children: React.ReactNode; totalLabel?: string;
}) {
  const [stripeSpec, setStripeSpec] = useState<StripeSpec | null>(null);
  const [stage, setStage] = useState<"idle" | "starting" | "form" | "confirming">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const busy = stage !== "idle";

  async function go() {
    setMsg(null); setStage("starting");
    try {
      const res = await fetch(`/api/payfx/pay/${encodeURIComponent(orderRef)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ via }) });
      const data = (await res.json().catch(() => ({}))) as { inline?: InlineSpec | StripeSpec | null; checkoutUrl?: string | null; paid?: boolean; receiptUrl?: string; redirect?: string; error?: string };
      if (data.paid && data.receiptUrl) { window.location.href = data.receiptUrl; return; }
      if (data.redirect) { window.location.href = data.redirect; return; }
      if (data.error) { setMsg(data.error); setStage("idle"); return; }
      if (data.inline?.gateway === "stripe") { setStripeSpec(data.inline); setStage("idle"); return; }
      if (!data.inline) { if (data.checkoutUrl) { window.location.href = data.checkoutUrl; return; } setMsg("Something went wrong. Please try again."); setStage("idle"); return; }
      const r = await payOnSite(data.inline, data.checkoutUrl ?? null, setStage);
      if ("receiptUrl" in r) { window.location.href = r.receiptUrl; return; }
      if ("redirected" in r) return;
      if ("message" in r) setMsg(r.message);
    } catch {
      setMsg("Network error. Please try again.");
    }
    setStage("idle");
  }

  return (
    <>
      <button type="button" onClick={go} onMouseEnter={() => via && preloadGateway(via)} disabled={busy} className={className} style={style}>
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {stage === "confirming" ? "Confirming your payment…" : "Opening secure card form…"}</> : children}
      </button>
      {stripeSpec && <StripePayDialog spec={stripeSpec} total={totalLabel} onClose={() => setStripeSpec(null)} />}
      {msg && <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{msg}</p>}
    </>
  );
}
