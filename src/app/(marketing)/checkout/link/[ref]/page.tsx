import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, Download, FileText, Lock, ShieldCheck } from "lucide-react";
import { getOrder, linkExpired } from "@/lib/payfx/store";
import { confirmPayment } from "@/lib/payfx/orders";
import { money } from "@/lib/payfx/catalog";
import { documentNumber } from "@/lib/payfx/pdf";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { site } from "@/lib/site";
import { HowItWorks } from "@/components/payfx/how-it-works";
import { serviceView } from "@/lib/payfx/service";
import { getBankSettings, transferAvailable, TRANSFER_OFFERED } from "@/lib/payfx/transfer";
import { toTransferView } from "@/lib/payfx/transfer-view";
import { TransferButton } from "@/components/payfx/transfer-modal";
import { customerGateways, usableGateways } from "@/lib/payfx/gateways";
import { InlinePayButton } from "@/components/payfx/inline-pay-button";
import { InvoicePayPanel } from "@/components/payfx/invoice-pay-panel";
import { getInvoiceLinks } from "@/lib/payfx/invoice-links";

export const metadata: Metadata = {
  title: "Payment request",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

const dateStr = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) : "");

/** Customer-facing page for a payment link created in the admin. */
export default async function PaymentLinkPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ pay?: string; paid?: string }> }) {
  const [{ ref }, sp, bank] = await Promise.all([params, searchParams, getBankSettings()]);
  let order = await getOrder(ref).catch(() => null);
  if (!order) notFound();
  // Catch payments whose redirect back was missed.
  if (order.status !== "paid" && order.payRef) order = (await confirmPayment(order.payRef).catch(() => null)) ?? order;
  const paid = order.status === "paid";
  const expired = linkExpired(order);
  const total = money(order.total, order.currency);
  const first = order.customer.name.split(" ")[0];
  const canTransfer = !paid && !expired && order.currency === "NGN" && (TRANSFER_OFFERED || order.gateway === "transfer") && transferAvailable(bank);
  // Every card gateway that's connected and takes this invoice's currency; the invoice's own gateway first.
  const cardGateways = customerGateways(await usableGateways(order.currency));
  // Invoice-link orders are paid on each service's invoice link; with invoice links on, card gateways are off.
  const byInvoiceLink = order.gateway === "invoice_link";
  const canCard = !paid && !expired && !byInvoiceLink && !(await getInvoiceLinks()).enabled && cardGateways.length > 0;
  const awaiting = !paid && !byInvoiceLink && order.transfer?.status === "submitted";

  return (
    <section className="container max-w-xl py-10 sm:py-14">
      <article className="card overflow-hidden p-0">
        <header className="bg-brand-900 px-6 py-6 text-white sm:px-8">
          <p className="text-sm text-white/70">Payment request from</p>
          <p className="text-2xl font-bold text-lime-400">{site.name}</p>
          <p className="mt-1 text-xs text-white/60">{site.company}{site.rcNumber ? ` (${site.rcNumber})` : ""}</p>
        </header>

        <div className="space-y-6 px-6 py-6 sm:px-8">
          {paid ? (
            <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Payment received. Thank you, {first}!</p>
                <p className="mt-0.5 text-sm">We received {total} on {dateStr(order.paidAt)}. {sp.paid ? "Your receipt has been generated and emailed to you. You can also download it below." : "Your receipt is ready below."}</p>
              </div>
            </div>
          ) : expired ? (
            <div className="flex items-start gap-3 rounded-2xl bg-slate-100 p-4 dark:bg-white/5">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
              <div>
                <p className="font-semibold">This payment link has expired</p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                  It expired on {dateStr(order.link?.expiresAt)}. Please <Link href="/contact" className="font-medium underline">contact us</Link> for a new link.
                </p>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm text-slate-500">Hello {first},</p>
              <p className="mt-1 text-lg font-semibold">You have a payment request of {total}</p>
              {order.link?.message && <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-sm text-slate-700 dark:bg-white/5 dark:text-slate-200">{order.link.message}</p>}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice {order.invoiceNumber}</p>
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
              {order.items.map((l) => (
                <li key={l.id} className="flex items-start gap-3 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-50 ring-1 ring-slate-200 dark:bg-white" dangerouslySetInnerHTML={{ __html: logoSvg(l.logo in LOGOS ? l.logo : "other", { size: 20 }) }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{l.name}{l.subtitle ? <span className="text-slate-500"> ({l.subtitle})</span> : null}</p>
                    <p className="text-xs text-slate-500">{l.period}{l.purpose && !l.purpose.startsWith("Payment requested by") ? ` · ${l.purpose}` : ""}</p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums">{money(l.amount, order.currency)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-baseline justify-between rounded-2xl bg-brand-900 px-5 py-4 text-white">
              <span className="text-sm font-semibold text-lime-400">{paid ? "TOTAL PAID" : "TOTAL"}</span>
              <span className="text-xl font-bold tabular-nums">{total}</span>
            </div>
          </div>

          {awaiting && (
            <div className="flex items-start gap-3 rounded-2xl bg-sky-50 p-4 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
              <Clock className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Transfer receipt received</p>
                <p className="mt-0.5 text-sm">We&apos;re confirming your bank transfer and will email you once it&apos;s done. No need to pay again.</p>
              </div>
            </div>
          )}

          {!expired && (
            <HowItWorks
              email={order.customer.email}
              siteHost={site.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
              stage={!paid ? 1 : order.items.some((l) => serviceView(order, l).hasDetails) ? 4 : 2}
            />
          )}

          {!paid && !expired && byInvoiceLink && (
            <InvoicePayPanel
              orderRef={order.ref} invoiceNumber={order.invoiceNumber} email={order.customer.email}
              reported={order.transfer?.status === "submitted"}
              lines={order.items.filter((l) => l.payUrl).map((l) => ({ id: l.id, name: l.name, subtitle: l.subtitle, amountLabel: money(l.amount, order.currency), url: l.payUrl! }))}
            />
          )}

          {!paid && !expired && !byInvoiceLink && (
            <div className="space-y-3">
              {canCard && (
                <>
                  <p className="text-sm font-semibold">Choose how to pay</p>
                  {cardGateways.map((g, i) => (
                    <InlinePayButton key={g} orderRef={order.ref} via={g} totalLabel={total} className={`btn btn-lg w-full ${i === 0 ? "btn-primary" : "btn-outline"}`}>
                      {g === "stripe"
                        ? <Lock className="h-[18px] w-[18px]" />
                        : g === "paystack"
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src="/logos/paystack.svg" alt="" width={18} height={18} className="h-[18px] w-[18px] rounded bg-white p-0.5" />
                        : <span className="grid h-[18px] w-[18px] place-items-center rounded bg-[#F5A623] text-[11px] font-bold text-white">F</span>}
                      {g === "stripe" ? `Pay ${total} by card` : `Pay ${total} with ${g === "paystack" ? "Paystack" : "Flutterwave"}`}
                    </InlinePayButton>
                  ))}
                  <p className="flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Lock className="h-3.5 w-3.5" /> {cardGateways[0] === "stripe" ? "Pay right here on this page by card." : "Pay right here on this page: card, bank transfer or USSD."} {cardGateways[0] === "stripe" ? "Encrypted card payment." : `Secured by ${cardGateways.map((g) => (g === "paystack" ? "Paystack" : "Flutterwave")).join(" and ")}.`}
                  </p>
                </>
              )}
              {canTransfer && (
                <>
                  {canCard && <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400">or</p>}
                  <TransferButton
                    view={toTransferView(order, bank)}
                    autoOpen={sp.pay === "transfer"}
                    className={canCard ? "btn btn-outline btn-lg w-full" : "btn btn-primary btn-lg w-full"}
                    label={awaiting ? "Bank details and receipts" : canCard ? "Pay by direct bank transfer" : `Pay ${total} by bank transfer`}
                  />
                </>
              )}
              {!canCard && !canTransfer && <p className="text-center text-sm text-slate-500">Online payment is not available right now. Please <Link href="/contact" className="underline">contact us</Link> to pay.</p>}
              {order.link?.expiresAt && <p className="text-center text-xs text-slate-500">This link expires on {dateStr(order.link.expiresAt)}.</p>}
            </div>
          )}

          {paid && (
            <div>
              <p className="text-sm font-semibold">Your receipts</p>
              <p className="mt-0.5 text-xs text-slate-500">{order.items.length > 1 ? "One receipt for each service, with its own logo, plus one for the whole order." : "Your receipt, with the service's logo."}</p>
              <ul className="mt-3 space-y-2">
                {order.items.map((l, i) => (
                  <li key={l.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-50 ring-1 ring-slate-200 dark:bg-white" dangerouslySetInnerHTML={{ __html: logoSvg(l.logo in LOGOS ? l.logo : "other", { size: 18 }) }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.name}{l.subtitle ? ` (${l.subtitle})` : ""}</p>
                      <p className="text-xs text-slate-500">{documentNumber(order, "receipt", order.items.length > 1 ? i : undefined)} · {money(l.amount, order.currency)}</p>
                    </div>
                    <a href={`/checkout/invoice/${order.ref}/pdf?doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`} className="btn btn-dark btn-sm shrink-0"><Download className="h-4 w-4" /> Receipt</a>
                  </li>
                ))}
{order.items.length > 1 && (
                <li className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-lime-400 font-bold text-brand-950">W</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{order.items.length > 1 ? "Whole order" : `${order.items[0]?.name ?? "Order"}`}</p>
                    <p className="text-xs text-slate-500">{documentNumber(order, "receipt")} · {total}</p>
                  </div>
                  <a href={`/checkout/invoice/${order.ref}/pdf?doc=receipt&brand=webpurchase`} className="btn btn-dark btn-sm shrink-0"><Download className="h-4 w-4" /> Receipt</a>
                </li>
                )}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-5 dark:border-white/10">
            <Link href={`/checkout/invoice/${order.ref}`} className="btn btn-outline btn-sm"><FileText className="h-4 w-4" /> View invoice</Link>
            <a href={`/checkout/invoice/${order.ref}/pdf?doc=invoice`} className="btn btn-outline btn-sm"><Download className="h-4 w-4" /> Invoice PDF</a>
            <Link href="/account" className="btn btn-outline btn-sm">My services</Link>
          </div>
        </div>
      </article>

      <div className="mt-5 flex items-start gap-2 rounded-2xl border border-slate-200 p-4 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-lime-400" />
        <p>
          Genuine {site.name} payment links start with <strong>{site.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}/checkout/</strong>. We never ask for your card PIN, OTP or password.
          Questions? Email <a className="underline" href={`mailto:${site.email}`}>{site.email}</a> or call {site.phone}. <Link className="underline" href="/faq#payment-links">Payment link FAQs</Link>
        </p>
      </div>
    </section>
  );
}
