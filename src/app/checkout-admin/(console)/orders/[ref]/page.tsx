import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, CheckCircle2, Download, ExternalLink, FileText, Mail, Phone, Receipt, RefreshCw, Trash2, Undo2, XCircle } from "lucide-react";
import { getBankSettings, receiptUrl } from "@/lib/payfx/transfer";
import { sealAccess } from "@/lib/payfx/access";
import { serviceView, STATUS_LABEL } from "@/lib/payfx/service";
import { ServiceEditForm } from "@/components/payfx/service-edit-form";
import { getOrder } from "@/lib/payfx/store";
import { StoreError } from "@/lib/payfx/admin-store";
import { gatewayName, money } from "@/lib/payfx/catalog";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { documentNumber } from "@/lib/payfx/pdf";
import { Alert, Pill } from "@/components/ui";
import { site } from "@/lib/site";
import { publicSiteUrl } from "@/lib/payfx/site-url";
import { linkExpired } from "@/lib/payfx/store";
import { ShareLink } from "../../links/share-link";
import { SubmitButton } from "@/components/forms";
import {
  confirmTransferAction, deleteOrderAction, emailCustomerAction, markPaidAction, markUnpaidAction, rejectTransferAction, saveOrderNoteAction, verifyOrderAction,
} from "../../../actions";
import { ConfirmForm } from "../../confirm-form";
import { Flash } from "../../flash";

export const metadata = { title: "Order" };

const when = (s?: string) => (s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }) : "–");

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

export default async function AdminOrderPage({ params, searchParams }: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const [{ ref }, sp, base] = await Promise.all([params, searchParams, publicSiteUrl()]);
  let order;
  try {
    order = await getOrder(decodeURIComponent(ref));
  } catch (e) {
    return <Alert tone="error">{e instanceof StoreError || e instanceof Error ? e.message : "Could not load this order."}</Alert>;
  }
  if (!order) notFound();
  const paid = order.status === "paid";
  const transfer = order.transfer;
  // Invoice-link orders reuse the transfer record: "submitted" means the customer says they've paid.
  const byLink = order.gateway === "invoice_link";
  const [bank, receipts] = await Promise.all([
    getBankSettings(),
    Promise.all((transfer?.receipts ?? []).map(async (r) => ({ ...r, url: await receiptUrl(r.path) }))),
  ]);
  const when2 = (s?: string) => (s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }) : "");
  const pdf = (q: string) => `/checkout/invoice/${order.ref}/pdf?${q}`;

  return (
    <>
      <Link href="/checkout-admin/orders" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> Orders</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Invoice {order.invoiceNumber}</h1>
            {paid ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">Awaiting payment</Pill>}
          </div>
          <p className="muted mt-1 text-sm">Created {when(order.createdAt)}{paid ? ` · Paid ${when(order.paidAt)}` : ""}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-bold">{money(order.total, order.currency)}</p>
          {order.currency !== "NGN" && <p className="text-sm text-slate-500">{money(order.ngnTotal)} at ₦{order.rate.toLocaleString("en-US")}/US$1</p>}
        </div>
      </div>
      <Flash notice={sp.notice} error={sp.error} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card">
            <h2 className="font-semibold">Customer</h2>
            <dl className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
              <Row label="Name">{order.customer.name}</Row>
              <Row label="Email"><a className="text-brand-700 hover:underline dark:text-lime-400" href={`mailto:${order.customer.email}`}>{order.customer.email}</a></Row>
              {order.customer.phone && <Row label="Phone"><a className="hover:underline" href={`tel:${order.customer.phone}`}>{order.customer.phone}</a></Row>}
              {order.customer.company && <Row label="Company">{order.customer.company}</Row>}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`mailto:${order.customer.email}?subject=${encodeURIComponent(`Invoice ${order.invoiceNumber}`)}`} className="btn btn-outline btn-sm"><Mail className="h-4 w-4" /> Write email</a>
              {order.customer.phone && <a href={`tel:${order.customer.phone}`} className="btn btn-outline btn-sm"><Phone className="h-4 w-4" /> Call</a>}
              <Link href={`/checkout-admin/orders?q=${encodeURIComponent(order.customer.email)}`} className="btn btn-outline btn-sm">All orders from this customer</Link>
            </div>
          </section>

          <section className="card p-0">
            <h2 className="px-6 pt-5 font-semibold">Items</h2>
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/10">
              {order.items.map((l, i) => (
                <li key={l.id} className="flex items-start gap-3 px-6 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 dark:bg-white/10" dangerouslySetInnerHTML={{ __html: logoSvg(l.logo in LOGOS ? l.logo : "other", { size: 20 }) }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{l.name}{l.subtitle ? <span className="text-slate-500"> ({l.subtitle})</span> : null}</p>
                    <p className="text-xs text-slate-500">{l.period}</p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      <a className="text-brand-700 hover:underline dark:text-lime-400" href={pdf(`doc=invoice&brand=item&item=${encodeURIComponent(l.id)}`)}>Item invoice {documentNumber(order, "invoice", i)}</a>
                      {paid && <a className="text-brand-700 hover:underline dark:text-lime-400" href={pdf(`doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`)}>Item receipt</a>}
                    </div>
                  </div>
                  <span className="shrink-0 text-right text-sm font-semibold">
                    {money(l.amount, order.currency)}
                    {order.currency !== "NGN" && <span className="block text-xs font-normal text-slate-500">{money(l.ngnAmount)}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t border-slate-100 px-6 py-4 font-semibold dark:border-white/10">
              <span>Total</span><span>{money(order.total, order.currency)}</span>
            </div>
          </section>

          {paid && (
            <section className="card">
              <h2 className="font-semibold">Customer service dashboards</h2>
              <p className="mt-1 text-xs text-slate-500">
                What {order.customer.email} sees for each service at /account. Login details are stored {sealAccess("x").encrypted ? "encrypted" : "as text (set CREDENTIALS_ENCRYPTION_KEY in Vercel to encrypt)"} and never emailed.
              </p>
              <div className="mt-3 space-y-3">
                {order.items.map((l) => {
                  const v = serviceView(order, l);
                  const dash = `/account/services/${encodeURIComponent(order.ref)}/${encodeURIComponent(l.id)}`;
                  return (
                    <details key={l.id} className="rounded-2xl border border-slate-200 p-3 dark:border-white/10" open={order.items.length === 1}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-medium">
                        {l.name}{l.subtitle ? ` (${l.subtitle})` : ""}
                        <Pill tone={v.status === "active" ? "green" : v.status === "setting_up" ? "blue" : "amber"}>{STATUS_LABEL[v.status]}</Pill>
                        {v.hasDetails ? <Pill tone="green">Login details set</Pill> : <Pill>No login details yet</Pill>}
                      </summary>
                      <div className="mt-3">
                        <ServiceEditForm
                          compact
                          orderRef={order.ref}
                          lineId={l.id}
                          returnTo={`/checkout-admin/orders/${encodeURIComponent(order.ref)}`}
                          values={{ ...v.details, status: v.rawStatus, renewsOverride: v.renewsOverride, computedEnd: v.end && !v.renewsOverride ? v.end.toISOString().slice(0, 10) : "", message: v.message }}
                        />
                        <a href={dash} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-700 underline dark:text-lime-400"><ExternalLink className="h-3.5 w-3.5" /> Open the customer&apos;s dashboard (you can edit there too)</a>
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="font-semibold">Payment</h2>
            <dl className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
              <Row label="Gateway">{gatewayName(order.gateway)}</Row>
              <Row label="Currency">{order.currency}</Row>
              <Row label="Payment reference"><code className="text-xs">{order.paidRef || order.payRef}</code></Row>
              {order.attempts ? <Row label="Payment attempts">{order.attempts + 1}</Row> : null}
              {order.transactionId && <Row label="Transaction ID"><code className="text-xs">{order.transactionId}</code></Row>}
              {order.channel && <Row label="Paid with">{order.channel}</Row>}
              {order.manualPayment && <Row label="Recorded by">{order.manualPayment.by}{order.manualPayment.note ? ` · ${order.manualPayment.note}` : ""}</Row>}
              {order.source && <Row label="Created on">{order.source}</Row>}
              <Row label="Order ref"><code className="text-xs">{order.ref}</code></Row>
            </dl>
          </section>
        </div>

        <aside className="order-first space-y-6 lg:order-none">
          {transfer && (
            <section className={`card ${transfer.status === "submitted" && !paid ? "ring-2 ring-sky-400" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="flex items-center gap-2 font-semibold">{byLink ? <><Receipt className="h-4 w-4" /> Invoice link payment</> : <><Building2 className="h-4 w-4" /> Bank transfer</>}</h2>
                {paid || transfer.status === "confirmed" ? <Pill tone="green">{byLink ? "Approved" : "Confirmed"}</Pill>
                  : transfer.status === "submitted" ? <Pill tone="blue">{byLink ? "Says paid: approve" : "Receipt to check"}</Pill>
                  : transfer.status === "rejected" ? <Pill tone="red">{byLink ? "Not approved" : "Rejected"}</Pill>
                  : <Pill tone="amber">{byLink ? "Not reported yet" : "No receipt yet"}</Pill>}
              </div>
              {byLink ? (
                <div className="mt-1 space-y-1 text-xs text-slate-500">
                  <p>Paid on the invoice link{order.items.length > 1 ? "s" : ""} for {money(order.total, order.currency)}.{paid ? "" : " Check the payment in your Stripe dashboard before approving."}</p>
                  {order.items.filter((l) => l.payUrl).map((l) => (
                    <a key={l.id} href={l.payUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 underline dark:text-lime-400"><ExternalLink className="h-3 w-3" /> {l.name} invoice</a>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500">To {bank.bank} {bank.accountNumber} · narration {order.invoiceNumber} · amount {money(order.total, order.currency)}</p>
              )}
              {byLink && (transfer.reports?.length ?? 0) > 0 && (
                <ul className="mt-3 space-y-2">
                  {transfer.reports!.slice().reverse().map((r) => (
                    <li key={r.at} className="rounded-2xl bg-sky-50 p-3 text-xs text-sky-950 dark:bg-sky-950/40 dark:text-sky-100">
                      <p className="font-semibold">Customer said &quot;I&apos;ve paid&quot; · {when2(r.at)}</p>
                      {r.reference && <p className="mt-1">Reference: <code>{r.reference}</code></p>}
                      {r.note && <p className="mt-1">“{r.note}”</p>}
                    </li>
                  ))}
                </ul>
              )}

              {receipts.length > 0 ? (
                <ul className="mt-3 space-y-3">
                  {receipts.slice().reverse().map((r) => (
                    <li key={r.path} className="rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
                      {r.url && r.mime.startsWith("image/") ? (
                        <a href={r.url} target="_blank" rel="noreferrer" className="block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r.url} alt={`Receipt ${r.name}`} className="max-h-72 w-full rounded-lg bg-slate-50 object-contain dark:bg-white/5" />
                        </a>
                      ) : r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm w-full"><FileText className="h-4 w-4" /> Open PDF receipt</a>
                      ) : <p className="text-xs text-red-600">Couldn&apos;t load this file.</p>}
                      <p className="mt-2 text-xs text-slate-500">
                        Uploaded {when2(r.uploadedAt)}{r.senderName ? ` · from ${r.senderName}` : ""}
                      </p>
                      {r.note && <p className="mt-1 text-xs">“{r.note}”</p>}
                      {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-medium text-brand-700 underline dark:text-lime-400">Open full size</a>}
                    </li>
                  ))}
                </ul>
              ) : byLink ? null : <p className="mt-3 text-sm text-slate-500">The customer chose bank transfer but hasn&apos;t uploaded a receipt yet.</p>}
              {byLink && !paid && transfer.status === "awaiting_receipt" && <p className="mt-3 text-sm text-slate-500">The customer hasn&apos;t said they&apos;ve paid yet. If you can see the payment in Stripe, you can approve it anyway.</p>}

              {transfer.status === "rejected" && transfer.rejectedReason && <p className="mt-3 text-xs text-red-700 dark:text-red-300">Rejected: {transfer.rejectedReason}</p>}

              {!paid && byLink && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-white/10">
                  <ConfirmForm action={confirmTransferAction} message={`Approve the payment of ${money(order.total, order.currency)}? The order becomes paid and ${order.customer.email} is emailed a receipt for each service.`} className="space-y-2">
                    <input type="hidden" name="ref" value={order.ref} />
                    <input name="reference" className="input" placeholder="Stripe payment or receipt number (optional)" maxLength={120} />
                    <button className="btn btn-dark btn-sm w-full"><CheckCircle2 className="h-4 w-4" /> Approve payment and send receipts</button>
                  </ConfirmForm>
                  {transfer.status === "submitted" && (
                    <details>
                      <summary className="cursor-pointer text-sm text-red-700 dark:text-red-300">Not paid? Don&apos;t approve</summary>
                      <ConfirmForm action={rejectTransferAction} message="Mark this as not paid? The customer will be emailed." className="mt-2 space-y-2">
                        <input type="hidden" name="ref" value={order.ref} />
                        <input name="reason" className="input" placeholder="Reason, e.g. no payment on the invoice yet" maxLength={300} />
                        <button className="btn btn-sm w-full border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"><XCircle className="h-4 w-4" /> Not paid</button>
                      </ConfirmForm>
                    </details>
                  )}
                </div>
              )}

              {!paid && !byLink && receipts.length > 0 && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-white/10">
                  <p className="text-xs text-slate-600 dark:text-slate-300">Check your {bank.bank} account for a credit of <strong>{money(order.total, order.currency)}</strong> before confirming.</p>
                  <ConfirmForm action={confirmTransferAction} message={`Confirm you received ${money(order.total, order.currency)} in ${bank.bank}? The order becomes paid and the customer gets their receipt.`} className="space-y-2">
                    <input type="hidden" name="ref" value={order.ref} />
                    <input name="reference" className="input" placeholder="Bank reference / session ID (optional)" maxLength={120} />
                    <button className="btn btn-dark btn-sm w-full"><CheckCircle2 className="h-4 w-4" /> Payment received, confirm</button>
                  </ConfirmForm>
                  <details>
                    <summary className="cursor-pointer text-sm text-red-700 dark:text-red-300">Not received? Reject this receipt</summary>
                    <ConfirmForm action={rejectTransferAction} message="Reject this receipt? The customer will be emailed to upload a new one." className="mt-2 space-y-2">
                      <input type="hidden" name="ref" value={order.ref} />
                      <input name="reason" className="input" placeholder="Reason, e.g. amount doesn't match" maxLength={300} />
                      <button className="btn btn-sm w-full border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"><XCircle className="h-4 w-4" /> Reject receipt</button>
                    </ConfirmForm>
                  </details>
                </div>
              )}
            </section>
          )}

          {!paid && (
            <section className="card">
              <h2 className="font-semibold">Payment link</h2>
              <p className="mt-1 text-xs text-slate-500">{linkExpired(order) ? "This link has expired." : "Send this to the customer to pay " + (order.gateway === "transfer" ? "by bank transfer" : byLink ? "on the invoice link and tell you when they have" : "with " + (order.gateway === "paystack" ? "Paystack" : order.gateway === "stripe" ? "a card" : "Flutterwave")) + "."}</p>
              <div className="mt-3">
                <ShareLink compact url={`${base}/checkout/link/${order.ref}`} text={`Hello ${order.customer.name.split(" ")[0]}, here is your ${site.name} payment link for ${money(order.total, order.currency)} (invoice ${order.invoiceNumber}):`} />
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="font-semibold">Documents</h2>
            <div className="mt-3 grid gap-2">
              <a href={`/checkout/invoice/${order.ref}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm justify-start"><ExternalLink className="h-4 w-4" /> Customer invoice page</a>
              <a href={pdf("doc=invoice&brand=webpurchase")} className="btn btn-outline btn-sm justify-start"><FileText className="h-4 w-4" /> Invoice PDF</a>
              {paid && order.items.map((l) => (
                <a key={l.id} href={pdf(`doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`)} className="btn btn-dark btn-sm h-auto min-w-0 justify-start whitespace-normal py-2 text-left">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white" dangerouslySetInnerHTML={{ __html: logoSvg(l.logo in LOGOS ? l.logo : "other", { size: 14 }) }} />
                  Receipt: {l.name}{l.subtitle ? ` (${l.subtitle})` : ""}
                </a>
              ))}
              {paid && order.items.length > 1 && <a href={pdf("doc=receipt&brand=webpurchase")} className="btn btn-outline btn-sm justify-start"><Download className="h-4 w-4" /> Receipt PDF (whole order)</a>}
            </div>
          </section>

          <section className="card space-y-3">
            <h2 className="font-semibold">Actions</h2>
            {!paid && order.gateway !== "transfer" && !byLink && (
              <form action={verifyOrderAction}>
                <input type="hidden" name="ref" value={order.ref} />
                <SubmitButton className="btn btn-dark btn-sm w-full" pendingText="Checking…"><RefreshCw className="h-4 w-4" /> Check payment with {gatewayName(order.gateway)}</SubmitButton>
              </form>
            )}
            <form action={emailCustomerAction}>
              <input type="hidden" name="ref" value={order.ref} />
              <input type="hidden" name="kind" value={paid ? "receipt" : "invoice"} />
              <SubmitButton className="btn btn-outline btn-sm w-full" pendingText="Sending…">
                {paid ? <><Receipt className="h-4 w-4" /> Email receipt to customer</> : <><Mail className="h-4 w-4" /> Email invoice to customer</>}
              </SubmitButton>
            </form>
            {paid && (
              <ConfirmForm action={markUnpaidAction} message="Set this order back to unpaid? Only do this if it was marked paid by mistake.">
                <input type="hidden" name="ref" value={order.ref} />
                <button className="btn btn-outline btn-sm w-full"><Undo2 className="h-4 w-4" /> Set back to unpaid</button>
              </ConfirmForm>
            )}
          </section>

          {!paid && !byLink && transfer?.status !== "submitted" && (
            <section className="card">
              <h2 className="font-semibold">Record a payment</h2>
              <p className="mt-1 text-xs text-slate-500">If the customer paid outside the gateway, e.g. by bank transfer.</p>
              <ConfirmForm action={markPaidAction} message="Mark this order as paid? The customer's receipt becomes available." className="mt-3 space-y-3">
                <input type="hidden" name="ref" value={order.ref} />
                <select name="method" className="input" defaultValue="bank_transfer" aria-label="Payment method">
                  <option value="stripe_invoice">Stripe invoice</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="cash">Cash</option>
                  <option value="pos">POS</option>
                  <option value="other">Other</option>
                </select>
                <input name="reference" className="input" placeholder="Bank reference (optional)" maxLength={120} />
                <input name="note" className="input" placeholder="Note (optional)" maxLength={500} />
                <button className="btn btn-dark btn-sm w-full">Mark as paid</button>
              </ConfirmForm>
            </section>
          )}

          <section className="card">
            <h2 className="font-semibold">Private note</h2>
            <form action={saveOrderNoteAction} className="mt-3 space-y-2">
              <input type="hidden" name="ref" value={order.ref} />
              <textarea name="note" className="input min-h-20" defaultValue={order.adminNote ?? ""} placeholder="Only admins see this" maxLength={2000} aria-label="Private note" />
              <SubmitButton className="btn btn-outline btn-sm" pendingText="Saving…">Save note</SubmitButton>
            </form>
          </section>

          {!paid && (
            <ConfirmForm action={deleteOrderAction} message={`Delete invoice ${order.invoiceNumber}? The customer's invoice link will stop working. This cannot be undone.`}>
              <input type="hidden" name="ref" value={order.ref} />
              <button className="btn btn-sm w-full border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /> Delete unpaid order</button>
            </ConfirmForm>
          )}
        </aside>
      </div>
    </>
  );
}
