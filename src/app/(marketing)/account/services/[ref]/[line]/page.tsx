import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, CreditCard, Download, FileText, KeyRound, Mail, RefreshCw, UserRound } from "lucide-react";
import { requireCustomer } from "@/lib/payfx/customer-auth";
import { getOrder, listOrdersByEmail } from "@/lib/payfx/store";
import { gatewayName, money } from "@/lib/payfx/catalog";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { documentNumber } from "@/lib/payfx/pdf";
import { openAccess, serviceDates } from "@/lib/payfx/access";
import { site } from "@/lib/site";
import { AccessReveal } from "../../../access-reveal";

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
export default async function ServiceDashboard({ params }: { params: Promise<{ ref: string; line: string }> }) {
  const email = await requireCustomer();
  const { ref, line } = await params;
  const order = await getOrder(decodeURIComponent(ref)).catch(() => null);
  if (!order || order.customer.email.toLowerCase() !== email || order.status !== "paid") notFound();
  const index = order.items.findIndex((l) => l.id === decodeURIComponent(line));
  if (index < 0) notFound();
  const l = order.items[index];
  const many = order.items.length > 1;
  const dates = serviceDates(l, order);
  const access = openAccess(order.access?.[l.id]);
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
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${dates.active ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{dates.active ? "ACTIVE" : "EXPIRED"}</span>
            <p className="mt-2 text-sm opacity-90">{dates.end ? `${dates.active ? "Renews" : "Ended"} ${day(dates.end)}` : "One-time payment"}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card icon={<KeyRound className="h-4 w-4" />} title="Login details">
          {access
            ? <AccessReveal value={access} />
            : <p className="text-sm text-slate-600 dark:text-slate-300">Your login details for {l.name} will appear here as soon as we&apos;ve set them up. We&apos;ll email you when they&apos;re ready.</p>}
          {order.access?.[l.id]?.updatedAt && <p className="mt-2 text-xs text-slate-500">Updated {day(order.access[l.id].updatedAt)}</p>}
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
