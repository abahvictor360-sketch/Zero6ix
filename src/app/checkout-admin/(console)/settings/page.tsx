import { CheckCircle2, XCircle } from "lucide-react";
import { adminEmails, emailLoginEnabled, passwordLoginEnabled, requireAdmin } from "@/lib/payfx/admin-auth";
import { adminStoreConfigured, getSettings, listProducts, StoreError } from "@/lib/payfx/admin-store";
import { getInvoiceLinks } from "@/lib/payfx/invoice-links";
import { ITEMS } from "@/lib/payfx/catalog";
import { gatewayName } from "@/lib/payfx/catalog";
import { getRateInfo } from "@/lib/payfx/settings";
import { gatewayStatus } from "@/lib/payfx/gateways";
import { envValue } from "@/lib/env";
import { site } from "@/lib/site";
import { Alert, PageHeader } from "@/components/ui";
import { BankForm, GatewayForm, InvoiceLinksForm, RateForm, RefreshRateButton, TestEmailButton } from "./forms";
import { getBankSettings } from "@/lib/payfx/transfer";

export const metadata = { title: "Settings" };

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 py-2 text-sm">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
      <span>{children}</span>
    </li>
  );
}

export default async function AdminSettings() {
  const admin = await requireAdmin();
  let settingsError = "";
  if (adminStoreConfigured()) {
    try { await getSettings(); } catch (e) {
      settingsError = e instanceof StoreError && (e.code === "42P01" || e.code === "PGRST205")
        ? "The settings table is missing. Run supabase/leadloop/checkout_admin.sql in Supabase to save settings here."
        : e instanceof StoreError ? e.message : "Could not load settings.";
    }
  }
  const [info, bank] = await Promise.all([getRateInfo(), getBankSettings()]);
  const gw = await gatewayStatus();
  const invoiceLinks = await getInvoiceLinks();
  const products = await listProducts().catch(() => null);
  const services = (products ?? ITEMS.map((i) => ({ id: i.id, name: i.name, subtitle: i.subtitle ?? null, amount_ngn: i.amount, active: true })))
    .map((p) => ({
      id: p.id, name: p.name, subtitle: p.subtitle ?? undefined, active: p.active,
      sitePriceUsd: Math.round((Number(p.amount_ngn) / info.rate) * 100) / 100,
      url: invoiceLinks.links[p.id]?.url ?? "", amountUsd: invoiceLinks.links[p.id]?.amountUsd,
    }))
    // Services with a link first.
    .sort((a, b) => Number(Boolean(b.url)) - Number(Boolean(a.url)));

  return (
    <>
      <PageHeader title="Settings" description="Checkout settings and how the site is connected." />
      {settingsError && <Alert tone="warning" className="mb-6">{settingsError}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card lg:row-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Exchange rate</h2>
              <p className="muted mt-1 text-sm">What customers paying in US dollars are charged.</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${info.mode === "live" && !info.fallback ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"}`}>
              {info.mode === "live" ? (info.fallback ? "Live (using backup)" : "● Live") : "Fixed"}
            </span>
          </div>
          <div className="my-4 grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-white/5">
            <div><p className="text-xs text-slate-500">Checkout charges</p><p className="text-lg font-bold">₦{info.rate.toLocaleString("en-US")}</p><p className="text-xs text-slate-500">per US$1</p></div>
            <div><p className="text-xs text-slate-500">Market rate</p><p className="text-lg font-bold">{info.market ? `₦${info.market.toLocaleString("en-US")}` : "Unavailable"}</p>
              <p className="text-xs text-slate-500">{info.marketUpdatedAt ? `Published ${new Date(info.marketUpdatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })}` : "open.er-api.com"}</p></div>
          </div>
          <RateForm info={info} />
          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-white/10"><RefreshRateButton /></div>
          <p className="hint mt-3">Each invoice keeps the rate it was created with, so changes never affect invoices already sent.</p>
        </section>

        <section className={`card ${invoiceLinks.enabled ? "ring-2 ring-sky-400" : ""}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-semibold">Invoice links</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${invoiceLinks.enabled ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"}`}>{invoiceLinks.enabled ? "On" : "Off"}</span>
          </div>
          <p className="muted mt-1 text-sm">A ready-made invoice link (e.g. a Stripe invoice) for each service. While this is on, checkout uses these links instead of the card gateways below.</p>
          <InvoiceLinksForm enabled={invoiceLinks.enabled} services={services} />
        </section>

        <section className="card">
          <h2 className="font-semibold">Bank transfer</h2>
          <p className="muted mb-4 mt-1 text-sm">The account customers pay into when they choose direct bank transfer.</p>
          <BankForm bank={bank} />
        </section>

        <section className="card">
          <h2 className="font-semibold">Payment gateways</h2>
          <p className="muted mt-1 text-sm">Switch card gateways on or off for new payments. The first one switched on is the default. Keys are set in Vercel.</p>
          <GatewayForm
            gateways={(["stripe", "flutterwave", "paystack"] as const).map((g) => ({
              id: g, name: g === "stripe" ? "Stripe (card form on your page)" : gatewayName(g), enabled: gw[g].enabled, configured: gw[g].configured, currencies: gw[g].currencies,
              keyName: g === "stripe" ? "STRIPE_SECRET_KEY + STRIPE_PUBLISHABLE_KEY" : g === "paystack" ? "PAYSTACK_SECRET_KEY" : "FLUTTERWAVE_SECRET_KEY",
            }))}
          />
          <p className="hint mt-3">Switching a gateway off only stops new payments with it. Payments already made are still checked and confirmed.</p>
        </section>

        <section className="card">
          <h2 className="font-semibold">Admins and sign-in</h2>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
            {adminEmails().map((e) => <Status key={e} ok>{e}{e === admin ? " (you)" : ""}</Status>)}
            <Status ok={emailLoginEnabled()}>Email sign-in links {emailLoginEnabled() ? "on" : "off (needs RESEND_API_KEY)"}</Status>
            <Status ok={passwordLoginEnabled()}>Password sign-in {passwordLoginEnabled() ? "on" : "off (set CHECKOUT_ADMIN_PASSWORD to turn on)"}</Status>
          </ul>
          <p className="hint mt-2">To add or remove admins, edit CHECKOUT_ADMIN_EMAILS in Vercel (comma separated) and redeploy.</p>
        </section>

        <section className="card">
          <h2 className="font-semibold">Email and database</h2>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
            <Status ok={Boolean(envValue("RESEND_API_KEY"))}>Emails send from {process.env.EMAIL_FROM ?? "the default sender"}</Status>
            <Status ok>Contact form messages go to {process.env.CONTACT_FORM_TO ?? site.email}</Status>
            <Status ok={adminStoreConfigured()}>Database (Supabase leadloop) {adminStoreConfigured() ? "connected" : "not connected (PAYFX_SUPABASE_SERVICE_ROLE_KEY missing)"}</Status>
            <Status ok={!settingsError && adminStoreConfigured()}>Admin tables {settingsError ? "missing" : adminStoreConfigured() ? "ready" : "unknown"}</Status>
          </ul>
          <div className="mt-3"><TestEmailButton /></div>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="font-semibold">Business details on invoices</h2>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Company</dt><dd className="font-medium">{site.company}</dd></div>
            <div><dt className="text-slate-500">RC number</dt><dd className="font-medium">{process.env.NEXT_PUBLIC_RC_NUMBER ?? "–"}</dd></div>
            <div><dt className="text-slate-500">Email</dt><dd className="font-medium">{site.email}</dd></div>
            <div><dt className="text-slate-500">Phone</dt><dd className="font-medium">{site.phone}</dd></div>
            <div className="sm:col-span-2"><dt className="text-slate-500">Address</dt><dd className="font-medium">{site.address}</dd></div>
          </dl>
          <p className="hint mt-3">Ask Claude to change these, as they are part of the website code.</p>
        </section>
      </div>
    </>
  );
}
