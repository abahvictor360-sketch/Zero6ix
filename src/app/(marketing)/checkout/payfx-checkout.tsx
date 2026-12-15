"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, FileSearch, Loader2, Lock, ShieldCheck } from "lucide-react";
import type { CurrencyCode, PayfxItem } from "@/lib/payfx/catalog";
import type { TransferView } from "@/lib/payfx/transfer-view";
import { TransferModal } from "@/components/payfx/transfer-modal";
import { payOnSite, preloadGateway, type InlineSpec } from "@/components/payfx/inline-pay";
import type { ServiceTheme } from "@/lib/payfx/theme";
import { StripeCardFields, type CardFieldsHandle, type StripeSpec } from "@/components/payfx/stripe-card";
import { InvoicePayPanel } from "@/components/payfx/invoice-pay-panel";

/** usd: the fixed amount of the service's invoice link, when set. */
type Item = PayfxItem & { logoSvg: string; logoTitle: string; usd?: number; payUrl?: string; payLabel?: string };
type InvoiceOrder = { ref: string; invoiceNumber: string; email: string; payUrls: { id: string; url: string }[]; opened: boolean };
type Currencies = Record<CurrencyCode, { code: CurrencyCode; symbol: string; perNgn: number }>;
type GatewayKey = "stripe" | "paystack" | "flutterwave" | "transfer";
type Gateways = Record<GatewayKey, { on: boolean; currencies: string[]; publishableKey?: string }>;
const ORDER: GatewayKey[] = ["stripe", "flutterwave", "paystack", "transfer"];

const round2 = (n: number) => Math.round(n * 100) / 100;

const GATEWAY_INFO = {
  stripe: { name: "Debit or credit card", sub: "Visa, Mastercard, Amex: pay right here", mark: "▭", cls: "bg-slate-900 text-white", logo: undefined as string | undefined },
  flutterwave: { name: "Debit or credit card", sub: "Visa, Mastercard, Verve", mark: "▭", cls: "bg-slate-900 text-white", logo: undefined as string | undefined },
  paystack: { name: "Paystack", sub: "Card, bank, transfer, USSD", mark: "P", cls: "bg-white ring-1 ring-slate-200", logo: "/logos/paystack.svg" },
  transfer: { name: "Direct bank transfer", sub: "Pay into our Fidelity Bank account, then upload your receipt", mark: "₦", cls: "bg-brand-900 text-lime-400", logo: undefined as string | undefined },
} as const;

export function PayfxCheckout({
  items, single, rate, currencies, gateways, ready, liveRate = null, theme = null, usdOnly: usdOnlyProp = false, invoiceMode = false,
}: { items: Item[]; single: boolean; rate: number; currencies: Currencies; gateways: Gateways; ready: boolean; liveRate?: { refreshSeconds: number } | null; theme?: ServiceTheme | null; usdOnly?: boolean;
  /** Pay by invoice link: no card form; each service is paid on its own invoice link, then the customer tells us. */
  invoiceMode?: boolean }) {
  const usdOnly = usdOnlyProp || invoiceMode;
  const router = useRouter();
  // Live rate: re-render from the server every few minutes so prices follow the market.
  useEffect(() => {
    if (!liveRate) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, Math.max(60, Math.min(liveRate.refreshSeconds, 300)) * 1000);
    return () => clearInterval(t);
  }, [liveRate, router]);
  const [selected, setSelected] = useState<string[]>(() => items.filter((i) => single || !i.test).map((i) => i.id));
  // With Stripe on, prices are shown and charged in US dollars only.
  const [currency, setCurrency] = useState<CurrencyCode>(usdOnly ? "USD" : "NGN");
  // Default: the first payment method that's switched on (Flutterwave, then Paystack, then bank transfer).
  const [gateway, setGateway] = useState<GatewayKey>(() => ORDER.find((g) => gateways[g].on && gateways[g].currencies.includes(usdOnly ? "USD" : "NGN")) ?? ORDER.find((g) => gateways[g].on) ?? "flutterwave");
  const cardRef = useRef<CardFieldsHandle>(null);
  const [transfer, setTransfer] = useState<{ view: TransferView; link: string } | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorLink, setErrorLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<InvoiceOrder | null>(null);
  const [stage, setStage] = useState<"starting" | "form" | "confirming">("starting");
  // Load the card form's script early so it opens instantly.
  useEffect(() => { if (!invoiceMode) preloadGateway(gateway); }, [gateway, invoiceMode]);
  const findRef = useRef<HTMLDialogElement>(null);
  const [findError, setFindError] = useState<string | null>(null);

  useEffect(() => {
    if (usdOnly) return;
    try { const c = localStorage.getItem("payfx-currency"); if (c === "USD" || c === "NGN") setCurrency(c); } catch {}
  }, [usdOnly]);

  const convert = (ngn: number, cur: CurrencyCode = currency) => round2(ngn * currencies[cur].perNgn);
  // An invoice link charges its own fixed amount in US dollars.
  const price = (i: Item) => (invoiceMode && i.usd ? i.usd : convert(i.amount));
  const money = (n: number, cur: CurrencyCode = currency) =>
    `${currencies[cur].symbol}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const takes = (g: keyof Gateways) => gateways[g].on && gateways[g].currencies.includes(currency);
  // When Stripe's on-page card form can take this currency, it is the only card option shown.
  const gatewayOk = (g: keyof Gateways) => takes(g) && !(takes("stripe") && (g === "flutterwave" || g === "paystack"));
  // Keep a usable gateway selected when the currency changes.
  useEffect(() => {
    if (!gatewayOk(gateway)) {
      const other = ORDER.find((g) => gatewayOk(g));
      if (other) setGateway(other);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency]);

  const services = items.filter((i) => !i.test);
  const chosen = items.filter((i) => selected.includes(i.id));
  const total = useMemo(() => round2(chosen.reduce((s, i) => s + price(i), 0)), [chosen, currency]); // eslint-disable-line react-hooks/exhaustive-deps
  const ngnTotal = chosen.reduce((s, i) => s + i.amount, 0);
  const pickedServices = services.filter((i) => selected.includes(i.id)).length;
  const allChecked = pickedServices === services.length && services.length > 0;

  function toggleAll(on: boolean) {
    const tests = selected.filter((id) => items.find((i) => i.id === id)?.test);
    setSelected(on ? [...services.map((i) => i.id), ...tests] : tests);
  }

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null); setErrorLink(null);
    const f = new FormData(e.currentTarget);
    const body = {
      name: String(f.get("name") ?? ""), email: String(f.get("email") ?? ""),
      phone: String(f.get("phone") ?? ""), company: String(f.get("company") ?? ""),
      gateway, currency, items: selected,
    };
    if (!body.name.trim() || !/^\S+@\S+\.\S+$/.test(body.email)) { setError("Enter your name and a valid email."); return; }
    if (invoiceMode) { await startInvoice({ ...body, gateway: "invoice_link" }); return; }
    if (!gatewayOk(gateway)) { setError("No payment method is available for this currency right now."); return; }
    setBusy(true); setStage("starting");
    // Stripe: check the card fields before creating the invoice.
    if (gateway === "stripe") {
      const bad = await cardRef.current?.validate();
      if (bad !== null && bad !== undefined) { setError(bad); setBusy(false); return; }
    }
    try {
      const res = await fetch("/api/payfx/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.inline?.gateway === "stripe") {
        setStage("confirming");
        const r = await cardRef.current!.pay({ ...(data.inline as StripeSpec), name: body.name, email: body.email });
        if ("receiptUrl" in r) { window.location.href = r.receiptUrl; return; }
        setError(r.message); setErrorLink(data.invoiceUrl ?? null); setBusy(false); return;
      }
      if (data.inline) {
        // Card form opens here, on our page; the customer never leaves the website.
        const r = await payOnSite(data.inline as InlineSpec, data.checkoutUrl ?? null, setStage);
        if ("receiptUrl" in r) { window.location.href = r.receiptUrl; return; }
        if ("redirected" in r) return;
        if ("message" in r) { setError(r.message); setErrorLink(data.invoiceUrl ?? null); }
        else { setError("Payment cancelled. Your invoice is saved; you can pay it any time."); setErrorLink(data.invoiceUrl ?? null); }
        setBusy(false); return;
      }
      if (data.checkoutUrl) { window.location.href = data.checkoutUrl; return; }
      if (data.transfer) { setTransfer({ view: data.transfer, link: data.linkUrl }); setTransferOpen(true); setBusy(false); return; }
      setError(data.error || "Something went wrong."); setErrorLink(data.invoiceUrl ?? null);
    } catch {
      setError("Network error. Please try again.");
    }
    setBusy(false);
  }

  /** Saves the invoice, then opens the service's invoice link in a new tab (one service) and shows the "I've paid" step. */
  async function startInvoice(body: Record<string, unknown>, openTab = true) {
    setBusy(true);
    // Open the tab now, while we still have the click: browsers block pop-ups opened after a wait.
    const tab = openTab && selected.length === 1 ? window.open("about:blank", "_blank") : null;
    try {
      const res = await fetch("/api/payfx/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!data.invoiceLink) {
        tab?.close();
        setError(data.error || "Something went wrong. Please try again."); setBusy(false); return;
      }
      const urls = data.invoiceLink.payUrls as InvoiceOrder["payUrls"];
      let opened = false;
      if (tab && urls.length === 1) {
        try { tab.opener = null; tab.location.href = urls[0].url; opened = true; } catch { tab.close(); }
      }
      setInvoiceOrder({ ...data.invoiceLink, opened });
    } catch {
      tab?.close();
      setError("Network error. Please try again.");
    }
    setBusy(false);
  }

  async function find(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFindError(null);
    const res = await fetch("/api/payfx/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
    const data = await res.json().catch(() => ({}));
    if (data.invoiceUrl) window.location.href = data.invoiceUrl; else setFindError(data.error ?? "Not found.");
  }

  const heading = single ? `Pay for ${items[0].name}${items[0].subtitle ? ` (${items[0].subtitle})` : ""}` : "Items and funding required";

  const itemsBlock = (
        <div>
          {!single && (
            <div className="mb-3 flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="h-4 w-4 rounded text-brand-700" checked={allChecked}
                  ref={(el) => { if (el) el.indeterminate = pickedServices > 0 && !allChecked; }}
                  onChange={(e) => toggleAll(e.target.checked)} />
                Select all
              </label>
              <span className="text-sm text-slate-500">{selected.length} of {items.length} selected</span>
            </div>
          )}
          <ul className="space-y-3">
            {items.map((i) => {
              const on = selected.includes(i.id);
              return (
                <li key={i.id} className={`card p-0 transition ${on ? (theme ? "ring-2" : "ring-2 ring-brand-600 dark:ring-lime-400") : ""}`} style={on && theme ? ({ "--tw-ring-color": theme.primary } as React.CSSProperties) : undefined}>
                  <label className="flex cursor-pointer gap-3 p-4 sm:gap-4 sm:p-5">
                    <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 rounded text-brand-700" checked={on} disabled={single} style={theme ? { color: theme.primary } : undefined}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))} />
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-900 ring-1 ring-slate-200 dark:bg-white dark:ring-0"
                      title={i.logoTitle} dangerouslySetInnerHTML={{ __html: i.logoSvg }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <strong className="font-semibold">{i.name}</strong>
                        {i.subtitle && <span className="text-sm text-slate-500">{i.subtitle}</span>}
                      </span>
                      <span className="mt-0.5 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">{i.period}</span>
                      <span className="mt-1.5 block text-sm leading-6 text-slate-600 dark:text-slate-400">{i.purpose}</span>
                    </span>
                    <span className="shrink-0 text-right font-semibold tabular-nums">{money(price(i))}</span>
                  </label>
                  {!single && (
                    <div className="border-t border-slate-100 px-5 py-2 text-right dark:border-white/10">
                      <Link href={`/checkout?item=${encodeURIComponent(i.id)}`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-lime-400">
                        Pay for this only <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
  );

  // One service paid on a ready-made payment link: no questions, the button goes straight to the payment page.
  const direct = invoiceMode && single && /^https:\/\/buy\.stripe\.com\//.test(items[0].payUrl ?? "") ? items[0] : null;
  const directBlock = direct?.payUrl ? (
    <div className="card space-y-4 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-slate-500">Total</span>
        <strong className="text-2xl tabular-nums">{money(price(direct))}</strong>
      </div>
      <a href={direct.payUrl} target="_blank" rel="noopener noreferrer" className="btn btn-dark btn-lg w-full" style={theme ? { backgroundColor: theme.primary, color: theme.ink } : undefined}>
        <Lock className="h-4 w-4" /> Pay for {direct.payLabel}
      </a>
      <p className="text-xs text-slate-500">Opens a secure Stripe payment page. Pay by card there; you get your receipt by email once we confirm it.</p>
      <details className="border-t border-slate-100 pt-3 dark:border-white/10" open={Boolean(invoiceOrder)}>
        <summary className="cursor-pointer text-sm font-medium" style={theme ? { color: theme.primary } : undefined}>Already paid? Let us know</summary>
        {invoiceOrder ? (
          <div className="mt-3"><InvoicePayPanel orderRef={invoiceOrder.ref} invoiceNumber={invoiceOrder.invoiceNumber} email={invoiceOrder.email} opened={false} lines={[]} theme={theme ? { primary: theme.primary, ink: theme.ink, soft: theme.soft } : null} step2Only /></div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const n = String(f.get("name") ?? ""), m = String(f.get("email") ?? "");
            if (!n.trim() || !/^\S+@\S+\.\S+$/.test(m)) { setError("Enter your name and the email you paid with."); return; }
            setError(null); startInvoice({ name: n, email: m, phone: "", company: "", gateway: "invoice_link", currency, items: selected }, false); }} className="mt-3 space-y-3" noValidate>
            <input name="name" className="input" placeholder="Full name" autoComplete="name" aria-label="Full name" />
            <input name="email" type="email" className="input" placeholder="Email you paid with" autoComplete="email" aria-label="Email" />
            {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={busy} className="btn btn-outline btn-lg w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Continue"}</button>
          </form>
        )}
      </details>
    </div>
  ) : null;

  const formBlock = directBlock ? directBlock : invoiceOrder ? (
    <div className="card space-y-4 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Pay {money(total)}</h2>
        <span className="text-xs text-slate-500">Invoice {invoiceOrder.invoiceNumber}</span>
      </div>
      <InvoicePayPanel
        orderRef={invoiceOrder.ref} invoiceNumber={invoiceOrder.invoiceNumber} email={invoiceOrder.email} opened={invoiceOrder.opened}
        lines={invoiceOrder.payUrls.map((p) => {
          const i = items.find((x) => x.id === p.id);
          return { id: p.id, name: i?.name ?? p.id, subtitle: i?.subtitle, amountLabel: i ? money(price(i)) : "", url: p.url };
        })}
        theme={theme ? { primary: theme.primary, ink: theme.ink, soft: theme.soft } : null}
      />
    </div>
  ) : (
    <>
          <form onSubmit={pay} className="card space-y-5 p-5 sm:p-6" noValidate>
            <div className="space-y-3">
              <h2 className="font-semibold">Your details</h2>
              <input name="name" className="input" placeholder="Full name" autoComplete="name" required aria-label="Full name" />
              <input name="email" type="email" className="input" placeholder="Email" autoComplete="email" required aria-label="Email" />
              <input name="phone" type="tel" className="input" placeholder="Phone (optional)" autoComplete="tel" aria-label="Phone" />
              <input name="company" className="input" placeholder="Company (optional)" autoComplete="organization" aria-label="Company" />
            </div>

            {!invoiceMode && <fieldset className="space-y-2">
              <legend className="mb-2 font-semibold">Payment method</legend>
              {(Object.keys(GATEWAY_INFO) as (keyof typeof GATEWAY_INFO)[]).filter((g) => gateways[g].on && (gatewayOk(g) || !(takes("stripe") && (g === "flutterwave" || g === "paystack")))).map((g) => {
                const info = GATEWAY_INFO[g];
                const ok = gatewayOk(g);
                const note = !gateways[g].on ? "Not available yet" : !ok ? `Not available for ${currency} payments` : info.sub;
                return (
                  <label key={g} style={theme && gateway === g && ok ? { borderColor: theme.primary, backgroundColor: theme.soft } : undefined} className={`flex items-center gap-3 rounded-2xl border p-3 transition ${!ok ? "cursor-not-allowed opacity-50" : "cursor-pointer"} ${gateway === g && ok ? "border-brand-700 bg-brand-50 dark:border-lime-400 dark:bg-lime-400/10" : "border-slate-200 dark:border-white/10"}`}>
                    <input type="radio" name="gateway" value={g} checked={gateway === g} disabled={!ok} onChange={() => setGateway(g)} className="sr-only" />
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-bold ${info.cls}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {info.logo ? <img src={info.logo} alt="" width={20} height={20} className="h-5 w-5" /> : info.mark}
                    </span>
                    <span><strong className="block text-sm">{info.name}</strong><span className="text-xs text-slate-500">{note}</span></span>
                  </label>
                );
              })}
            </fieldset>}

            {!invoiceMode && gateway === "stripe" && gatewayOk("stripe") && gateways.stripe.publishableKey && (
              <StripeCardFields ref={cardRef} publishableKey={gateways.stripe.publishableKey}
                amount={Math.round(total * 100)} currency={currency.toLowerCase()}
                theme={theme ? { primary: theme.primary } : null} />
            )}

            {!usdOnly && <fieldset>
              <legend className="mb-2 font-semibold">Currency</legend>
              <div className="grid grid-cols-2 gap-2">
                {(Object.values(currencies)).map((c) => (
                  <label key={c.code} className={`cursor-pointer rounded-full border px-3 py-2 text-center text-sm font-semibold ${currency === c.code ? "border-brand-700 bg-brand-900 text-white dark:border-lime-400 dark:bg-lime-400 dark:text-brand-950" : "border-slate-200 dark:border-white/10"}`}
                    style={theme && currency === c.code ? { backgroundColor: theme.primary, borderColor: theme.primary, color: theme.ink } : undefined}>
                    <input type="radio" name="currency" value={c.code} checked={currency === c.code} className="sr-only"
                      onChange={() => { setCurrency(c.code); try { localStorage.setItem("payfx-currency", c.code); } catch {} }} />
                    {c.symbol} {c.code}
                  </label>
                ))}
              </div>
            </fieldset>}

            <div className="rounded-2xl bg-brand-900 p-4 text-white dark:bg-brand-950 dark:ring-1 dark:ring-white/10" style={theme ? { backgroundColor: theme.deep, color: theme.deepInk } : undefined}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-white/70">Total</span>
                <strong className="text-2xl tabular-nums text-lime-400" style={theme ? { color: theme.deepInk } : undefined}>{money(total)}</strong>
              </div>
              {total > 0 && !single && !usdOnly && (
                <p className="mt-1 text-right text-xs text-white/60">
                  ≈ {currency === "NGN" ? money(convert(ngnTotal, "USD"), "USD") : money(ngnTotal, "NGN")}
                </p>
              )}
            </div>

            {!ready && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Online payment for this page is being set up. Please contact us to pay.</p>}
            {error && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                {error} {errorLink && <Link href={errorLink} className="font-semibold underline">View invoice</Link>}
              </p>
            )}
            <button type="submit" className="btn btn-dark btn-lg w-full" disabled={busy || !selected.length || !ready}
              style={theme ? { backgroundColor: theme.primary, color: theme.ink } : undefined}>
              {invoiceMode
                ? busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Opening your invoice…</> : <><Lock className="h-4 w-4" /> Continue to pay {total > 0 ? money(total) : ""}</>
                : busy
                ? <><Loader2 className="h-4 w-4 animate-spin" /> {gateway === "transfer" ? "Preparing your invoice…" : stage === "confirming" ? (gateway === "stripe" ? "Processing payment…" : "Confirming your payment…") : stage === "form" ? "Complete payment in the card form…" : "Opening secure card form…"}</>
                : <><Lock className="h-4 w-4" /> {gateway === "transfer" ? `Pay ${total > 0 ? money(total) : ""} by bank transfer` : `Pay ${total > 0 ? money(total) : "now"}`}</>}
            </button>
            {transfer && !transferOpen && (
              <p className="rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-900 dark:bg-lime-400/10 dark:text-lime-200">
                Invoice {transfer.view.invoiceNumber} is saved.{" "}
                <button type="button" onClick={() => setTransferOpen(true)} className="font-semibold underline">Show bank details</button>{" "}
                or <a href={transfer.link} className="font-semibold underline">open it later</a>.
              </p>
            )}
            <p className="flex items-start gap-2 text-xs text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              {invoiceMode
                ? "You pay by card on a secure invoice page that opens in a new tab, then let us know here. Once we confirm it, you get a receipt for each service with that service's logo."
                : "You pay right here on this page. You get an invoice, and a receipt for each service with that service's logo the moment the payment is confirmed. Card details go straight to our payment partner, never to us."}
            </p>
          </form>
          {transfer && <TransferModal view={transfer.view} open={transferOpen} onClose={() => setTransferOpen(false)} />}
    </>
  );

  const layout = theme && single ? theme.layout : "split";

  return (
    <>
      {theme && single ? (theme.layout === "form-top" ? <CompactHero item={items[0]} theme={theme} /> : <ServiceHero item={items[0]} theme={theme} />) : (
      <section className="bg-brand-900 py-10 text-white dark:bg-[#06140f] sm:py-14">
        <div className="container">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {single ? (
              <Link href="/checkout" className="inline-flex items-center gap-1 text-sm text-white/70 hover:text-white"><ArrowLeft className="h-4 w-4" /> All services</Link>
            ) : <span className="eyebrow !text-lime-300">Checkout</span>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => findRef.current?.showModal()} className="btn btn-ghost-light btn-sm"><FileSearch className="h-4 w-4" /> Find my invoice</button>
              <Link href="/account" className="btn btn-ghost-light btn-sm">My services</Link>
            </div>
          </div>
          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
            {!single && <span className="mr-3 text-lime-400">07</span>}{heading}
          </h1>
          <p className="mt-3 max-w-2xl text-white/75">
            {liveRate
              ? <span className="mr-1 inline-flex items-center gap-1.5 rounded-full bg-lime-400/15 px-2 py-0.5 text-xs font-semibold text-lime-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime-400" aria-hidden /> Live rate</span>
              : null}
            Exchange rate: US$1 = ₦{rate.toLocaleString("en-US")}.{" "}
            {single ? "Enter your details, then choose how to pay." : "Select the services you are paying for, or open one to pay for it alone."}
          </p>
        </div>
      </section>
      )}

      {layout === "split" && (
      <section className="container grid gap-8 py-10 lg:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        {itemsBlock}
        <aside className="lg:sticky lg:top-24 lg:self-start">{formBlock}</aside>
      </section>
      )}
      {layout === "service-top" && (
        // Service first, then the form underneath, in one column.
        <section className="py-10" style={{ backgroundColor: theme!.soft }}>
          <div className="container max-w-3xl space-y-6">
            {itemsBlock}
            <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider" style={{ color: theme!.primary }}>
              <span className="h-px flex-1" style={{ backgroundColor: `${theme!.primary}40` }} /> Payment <span className="h-px flex-1" style={{ backgroundColor: `${theme!.primary}40` }} />
            </div>
            {formBlock}
          </div>
        </section>
      )}
      {layout === "form-top" && (
        // Form first on a dark page, the service details underneath.
        <section className="-mt-px pb-14" style={{ backgroundColor: theme!.deep }}>
          <div className="container max-w-xl space-y-6">
            {formBlock}
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider" style={{ color: theme!.deepInk, opacity: 0.7 }}>What you&apos;re paying for</p>
              {itemsBlock}
            </div>
          </div>
        </section>
      )}

      <dialog ref={findRef} className="w-[min(92vw,420px)] rounded-3xl p-0 backdrop:bg-black/50 dark:bg-[#0b1f17] dark:text-white">
        <form onSubmit={find} className="space-y-3 p-6">
          <h2 className="text-lg font-semibold">Find my invoice</h2>
          <input name="invoiceNumber" className="input" placeholder="Invoice number, e.g. INV-2026-0001" required aria-label="Invoice number" />
          <input name="email" type="email" className="input" placeholder="Email used at checkout" required aria-label="Email" />
          {findError && <p className="text-sm text-red-600">{findError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => findRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-dark btn-sm">Open invoice</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Header for a single service's pay page: only that service's branding, in its own colours. */
function ServiceHero({ item, theme }: { item: Item; theme: ServiceTheme }) {
  return (
    <section className="relative overflow-hidden py-12 sm:py-16" style={{ background: `linear-gradient(135deg, ${theme.deep} 0%, ${theme.deep} 45%, ${theme.primary} 140%)`, color: theme.deepInk }}>
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-25 blur-3xl" style={{ backgroundColor: theme.primary }} />
      <div className="container relative">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl bg-white shadow-lg ring-4" style={{ ["--tw-ring-color" as string]: `${theme.primary}55` }}
            title={item.logoTitle} dangerouslySetInnerHTML={{ __html: item.logoSvg.replace(/width="24" height="24"/, 'width="44" height="44"') }} />
          <div className="min-w-0">
            {item.subtitle && <p className="text-sm font-semibold uppercase tracking-wider opacity-80">{item.subtitle}</p>}
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{item.name}</h1>
            <span className="mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: theme.primary, color: theme.ink }}>{item.period}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Compact, centred header on a dark page (used with the form-first layout). */
function CompactHero({ item, theme }: { item: Item; theme: ServiceTheme }) {
  return (
    <section className="relative overflow-hidden pb-8 pt-12 text-center sm:pt-16" style={{ backgroundColor: theme.deep, color: theme.deepInk }}>
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-72 w-[36rem] -translate-x-1/2 rounded-full opacity-30 blur-3xl" style={{ backgroundColor: theme.primary }} />
      <div className="container relative max-w-xl">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white shadow-lg"
          title={item.logoTitle} dangerouslySetInnerHTML={{ __html: item.logoSvg.replace(/width="24" height="24"/, 'width="36" height="36"') }} />
        <h1 className="mt-4 text-3xl font-bold tracking-tight">{item.name}</h1>
        {item.subtitle && <p className="mt-1 text-sm font-semibold uppercase tracking-wider opacity-75">{item.subtitle}</p>}
      </div>
    </section>
  );
}
