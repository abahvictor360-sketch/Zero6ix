import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock, Download, FileText, LogOut, RefreshCw } from "lucide-react";
import { requireCustomer } from "@/lib/payfx/customer-auth";
import { listOrdersByEmail, linkExpired, type PayfxOrder } from "@/lib/payfx/store";
import { money } from "@/lib/payfx/catalog";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { documentNumber } from "@/lib/payfx/pdf";
import { serviceView, STATUS_LABEL } from "@/lib/payfx/service";
import { Alert, EmptyState, Pill } from "@/components/ui";
import { customerLogoutAction } from "./actions";

export const metadata: Metadata = { title: "My services", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export default async function AccountPage() {
  const email = await requireCustomer();
  let orders: PayfxOrder[] = [];
  let error = "";
  try {
    orders = await listOrdersByEmail(email);
  } catch {
    error = "We couldn't load your services right now. Please refresh in a moment.";
  }
  const paid = orders.filter((o) => o.status === "paid");
  const waiting = orders.filter((o) => o.status === "pending" && !linkExpired(o));
  const services = paid.flatMap((o) => o.items.map((l, i) => {
    const v = serviceView(o, l);
    return { o, l, i, v, dates: { start: v.start, end: v.end, active: !v.expired } };
  }))
    .sort((a, b) => Number(b.dates.active) - Number(a.dates.active) || b.dates.start.getTime() - a.dates.start.getTime());
  const name = (orders[0]?.customer.name ?? "").split(" ")[0];

  return (
    <section className="container max-w-4xl py-10 sm:py-14">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">My services</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">{name ? `Hello, ${name}` : "Your services"}</h1>
          <p className="muted mt-1 text-sm">Signed in as {email}</p>
        </div>
        <form action={customerLogoutAction}>
          <button className="btn btn-outline btn-sm"><LogOut className="h-4 w-4" /> Sign out</button>
        </form>
      </div>

      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      {waiting.length > 0 && (
        <div className="mb-10">
          <h2 className="mb-3 text-lg font-semibold">Waiting for payment</h2>
          <ul className="space-y-3">
            {waiting.map((o) => (
              <li key={o.ref} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{o.items.map((l) => (l.subtitle ? `${l.name} (${l.subtitle})` : l.name)).join(", ")}</p>
                  <p className="text-sm text-slate-500">Invoice {o.invoiceNumber} · {money(o.total, o.currency)}</p>
                  {o.transfer?.status === "submitted" && <p className="mt-1 flex items-center gap-1 text-xs text-sky-700 dark:text-sky-300"><Clock className="h-3.5 w-3.5" /> Transfer receipt received, we&apos;re confirming it.</p>}
                </div>
                <Link href={`/checkout/link/${o.ref}`} className="btn btn-dark btn-sm shrink-0">{o.transfer?.status === "submitted" ? "View" : `Pay ${money(o.total, o.currency)}`}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">Services you&apos;ve paid for</h2>
      {!services.length ? (
        <EmptyState title="No paid services yet" description="Services appear here once a payment is confirmed." action={<Link href="/checkout" className="btn btn-dark btn-sm">Go to checkout</Link>} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {services.map(({ o, l, i, dates, v }) => (
            <li key={`${o.ref}-${l.id}`} className="card flex flex-col gap-4 p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-50 ring-1 ring-slate-200 dark:bg-white" dangerouslySetInnerHTML={{ __html: logoSvg(l.logo in LOGOS ? l.logo : "other", { size: 24 }) }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{l.name}</p>
                    <Pill tone={v.status === "active" ? "green" : v.status === "setting_up" ? "blue" : "amber"}>{STATUS_LABEL[v.status]}</Pill>
                  </div>
                  {l.subtitle && <p className="text-sm text-slate-500">{l.subtitle}</p>}
                  <p className="mt-1 text-xs text-slate-500">
                    Paid {day(dates.start)} · {l.period}
                    {dates.end && <> · {dates.active ? "Renews" : "Ended"} {day(dates.end)}</>}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm font-semibold">{money(l.amount, o.currency)}</p>
              </div>

              {v.hasDetails
                ? <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Login details ready: open the dashboard to view them.</p>
                : <p className="flex items-center gap-1.5 text-xs text-slate-500"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Paid. Your login details will appear on the dashboard once it&apos;s set up.</p>}
              {v.message && <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">{v.message}</p>}

              <div className="mt-auto flex flex-wrap gap-2">
                <Link href={`/account/services/${encodeURIComponent(o.ref)}/${encodeURIComponent(l.id)}`} className="btn btn-primary btn-sm">Open {l.name} dashboard</Link>
                <a href={`/checkout/invoice/${o.ref}/pdf?doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`} className="btn btn-dark btn-sm">
                  <Download className="h-4 w-4" /> Receipt {documentNumber(o, "receipt", o.items.length > 1 ? i : undefined)}
                </a>
                <Link href={`/checkout/invoice/${o.ref}`} className="btn btn-outline btn-sm"><FileText className="h-4 w-4" /> Invoice {o.invoiceNumber}</Link>
                {!dates.active && <Link href="/contact" className="btn btn-outline btn-sm"><RefreshCw className="h-4 w-4" /> Renew</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {paid.length > 0 && (
        <div className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">Payment history</h2>
          <div className="card divide-y divide-slate-100 p-0 dark:divide-white/10">
            {paid.map((o) => (
              <div key={o.ref} className="flex flex-col gap-2 px-5 py-3 text-sm sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Invoice {o.invoiceNumber} · {money(o.total, o.currency)}</p>
                  <p className="text-xs text-slate-500">Paid {day(o.paidAt ?? o.createdAt)} · {o.items.length} service{o.items.length === 1 ? "" : "s"}</p>
                </div>
                <a href={`/checkout/invoice/${o.ref}/pdf?doc=receipt&brand=webpurchase`} className="btn btn-outline btn-sm shrink-0"><Download className="h-4 w-4" /> Full receipt</a>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
