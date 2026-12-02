import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, CreditCard, Download, FileText, KeyRound, Mail, RefreshCw, UserRound } from "lucide-react";
import { currentCustomer } from "@/lib/payfx/customer-auth";
import { currentAdmin } from "@/lib/payfx/admin-auth";
import { redirect } from "next/navigation";
import { serviceView, STATUS_LABEL } from "@/lib/payfx/service";
import { ServiceEditForm } from "@/components/payfx/service-edit-form";
import { ServiceDetailsView } from "../../../service-details";
import { getOrder, listOrdersByEmail } from "@/lib/payfx/store";
import { gatewayName, money } from "@/lib/payfx/catalog";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { documentNumber } from "@/lib/payfx/pdf";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Service dashboard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const day = (d?: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) : "–");

/** Readable text on a brand colour. */
function inkFor(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum > 0.6 ? "#0f172a" : "#ffffff";
}

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">{icon}{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

/** One customer's dashboard for one paid service: payment, account, login details, receipts. */
export default async function ServiceDashboard({ params, searchParams }: { params: Promise<{ ref: string; line: string }>; searchParams: Promise<{ notice?: string; error?: string }> }) {
  const [{ ref, line }, sp, admin, customer] = await Promise.all([params, searchParams, currentAdmin(), currentCustomer()]);
  if (!admin && !customer) redirect("/account/login");
  const order = await getOrder(decodeURIComponent(ref)).catch(() => null);
  // The customer who paid, or a signed-in admin (who can also edit it).
  if (!order || order.status !== "paid" || (!admin && order.customer.email.toLowerCase() !== customer)) notFound();
  const email = order.customer.email.toLowerCase();
  const index = order.items.findIndex((l) => l.id === decodeURIComponent(line));
  if (index < 0) notFound();
  const l = order.items[index];
  const many = order.items.length > 1;
  const view = serviceView(order, l);
  const dates = { start: view.start, end: view.end, active: !view.expired };
  const logo = l.logo in LOGOS ? l.logo : "other";
  const color = LOGOS[logo].color === "#000000" ? "#111111" : LOGOS[logo].color;
  const ink = inkFor(color);

  // Every payment this customer has made for this same service (renewals included).
  const history = (await listOrdersByEmail(email).catch(() => []))
    .filter((o) => o.status === "paid")
    .flatMap((o) => o.items.map((x, i) => ({ o, x, i })).filter(({ x }) => x.id === l.id));

  return (
    <section className="container max-w-4xl py-8 sm:py-12">
      <Link href="/account" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> My services</Link>

      <header className="overflow-hidden rounded-3xl shadow-card" style={{ backgroundColor: color, color: ink }}>
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
          <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-white shadow-sm" dangerouslySetInnerHTML={{ __html: logoSvg(logo, { size: 48 }) }} />
          <div className="min-w-0 flex-1">
            <p className="text-sm opacity-80">Service dashboard</p>
            <h1 className="text-3xl font-bold tracking-tight">{l.name}</h1>
            {l.subtitle && <p className="mt-0.5 opacity-85">{l.subtitle}</p>}
          </div>
          <div className="sm:text-right">
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase ${view.status === "active" ? "bg-emerald-100 text-emerald-800" : view.status === "setting_up" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}`}>{STATUS_LABEL[view.status]}</span>
            <p className="mt-2 text-sm opacity-90">{dates.end ? `${dates.active ? "Renews" : "Ended"} ${day(dates.end)}` : "One-time payment"}</p>
          </div>
        </div>
      </header>

      {(sp.notice || sp.error) && (
        <p role="status" className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${sp.error ? "border-red-200 bg-red-50 text-red-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{sp.error || sp.notice}</p>
      )}

      {admin && (
        <details open className="mt-6 rounded-3xl border-2 border-dashed border-brand-700 bg-brand-50/60 p-5 dark:border-lime-400 dark:bg-lime-400/5">
          <summary className="cursor-pointer font-semibold">Admin: edit this dashboard <span className="text-xs font-normal text-slate-500">(only you see this panel; {order.customer.email} sees the result)</span></summary>
          <div className="mt-4">
            <ServiceEditForm
              orderRef={order.ref}
              lineId={l.id}
              returnTo={`/account/services/${encodeURIComponent(order.ref)}/${encodeURIComponent(l.id)}`}
              values={{ ...view.details, status: view.rawStatus, renewsOverride: view.renewsOverride, computedEnd: view.end && !view.renewsOverride ? day(view.end) : "", message: view.message }}
            />
            <Link href={`/checkout-admin/orders/${encodeURIComponent(order.ref)}`} className="mt-3 inline-block text-xs font-medium text-brand-700 underline dark:text-lime-400">Open the order in the admin</Link>
          </div>
        </details>
      )}

      {view.message && (
        <div className="mt-6 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          <p className="font-semibold">Message from {site.name}</p>
          <p className="mt-1 whitespace-pre-wrap">{view.message}</p>
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card icon={<KeyRound className="h-4 w-4" />} title="Login details">
          {view.hasDetails
            ? <ServiceDetailsView details={view.details} name={l.name} />
            : <p className="text-sm text-slate-600 dark:text-slate-300">Your login details for {l.name} will appear here as soon as we&apos;ve set them up. We&apos;ll email you when they&apos;re ready.</p>}
          {view.updatedAt && view.hasDetails && <p className="mt-2 text-xs text-slate-500">Updated {day(view.updatedAt)}</p>}
        </Card>

        <Card icon={<CreditCard className="h-4 w-4" />} title="Payment">
          <dl className="divide-y divide-slate-100 dark:divide-white/10">
            <Row label="Amount paid">{money(l.amount, order.currency)}</Row>
            <Row label="Date paid">{day(order.paidAt)}</Row>
            <Row label="Receipt no.">{documentNumber(order, "receipt", many ? index : undefined)}</Row>
            <Row label="Invoice no.">{documentNumber(order, "invoice", many ? index : undefined)}</Row>
            <Row label="Paid via">{gatewayName(order.gateway)}{order.channel ? ` (${order.channel})` : ""}</Row>
            {order.transactionId && <Row label="Transaction ID"><code className="text-xs">{order.transactionId}</code></Row>}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={`/checkout/invoice/${order.ref}/pdf?doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`} className="btn btn-dark btn-sm"><Download className="h-4 w-4" /> Download receipt</a>
            <a href={`/checkout/invoice/${order.ref}/pdf?doc=invoice&brand=item&item=${encodeURIComponent(l.id)}`} className="btn btn-outline btn-sm"><FileText className="h-4 w-4" /> Invoice</a>
          </div>
        </Card>

        <Card icon={<CalendarClock className="h-4 w-4" />} title="What you paid for">
          <dl className="divide-y divide-slate-100 dark:divide-white/10">
            <Row label="Service">{l.name}{l.subtitle ? ` (${l.subtitle})` : ""}</Row>
            <Row label="Period">{l.period}</Row>
            <Row label="Started">{day(dates.start)}</Row>
            {dates.end && <Row label={dates.active ? "Renews" : "Ended"}>{day(dates.end)}</Row>}
          </dl>
          {l.purpose && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{l.purpose}</p>}
          {!dates.active && <Link href="/contact" className="btn btn-dark btn-sm mt-4"><RefreshCw className="h-4 w-4" /> Renew {l.name}</Link>}
        </Card>

        <Card icon={<UserRound className="h-4 w-4" />} title="Your account">
          <dl className="divide-y divide-slate-100 dark:divide-white/10">
            <Row label="Email">{order.customer.email}</Row>
            <Row label="Name">{order.customer.name}</Row>
            {order.customer.company && <Row label="Company">{order.customer.company}</Row>}
            {order.customer.phone && <Row label="Phone">{order.customer.phone}</Row>}
          </dl>
          <a href={`mailto:${site.email}?subject=${encodeURIComponent(`${l.name}: ${documentNumber(order, "invoice")}`)}`} className="btn btn-outline btn-sm mt-4"><Mail className="h-4 w-4" /> Get help with this service</a>
        </Card>
      </div>

      {history.length > 0 && (
        <section className="card mt-6 p-0">
          <h2 className="px-5 pt-5 font-semibold">Payment history for {l.name}</h2>
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/10">
            {history.map(({ o, x, i }) => (
              <li key={`${o.ref}-${i}`} className="flex flex-col gap-2 px-5 py-3 text-sm sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{money(x.amount, o.currency)} · {x.period}</p>
                  <p className="text-xs text-slate-500">Paid {day(o.paidAt)} · Receipt {documentNumber(o, "receipt", o.items.length > 1 ? i : undefined)}</p>
                </div>
                <a href={`/checkout/invoice/${o.ref}/pdf?doc=receipt&brand=item&item=${encodeURIComponent(x.id)}`} className="btn btn-outline btn-sm shrink-0"><Download className="h-4 w-4" /> Receipt</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-6 text-center text-xs text-slate-500">{l.name} name and logo identify the service you paid for. Payments and receipts are handled by {site.name} ({site.company}).</p>
    </section>
  );
}
