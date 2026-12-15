import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { currenciesFor } from "@/lib/payfx/catalog";
import { getRateInfo, MARKET_REFRESH_SECONDS } from "@/lib/payfx/settings";
import { getBankSettings, transferAvailable, TRANSFER_OFFERED } from "@/lib/payfx/transfer";
import { getProducts } from "@/lib/payfx/products";
import { LOGOS, logoSvg } from "@/lib/payfx/icons";
import { GATEWAYS, gatewayStatus } from "@/lib/payfx/gateways";
import { storeConfigured } from "@/lib/payfx/store";
import { PayfxCheckout } from "./payfx-checkout";
import { serviceTheme } from "@/lib/payfx/theme";
import { getInvoiceLinks, linkFor } from "@/lib/payfx/invoice-links";

// Private payment page: not in the menu, sitemap or search results.
const META: Metadata = {
  title: "Checkout",
  description: "Select the services you are paying for, then pay with Flutterwave or Paystack.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  alternates: { canonical: null },
};

/** A single service's page carries that service's name and logo in the browser tab. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ item?: string }> }): Promise<Metadata> {
  const { item } = await searchParams;
  if (!item) return META;
  const one = (await getProducts()).items.find((i) => i.id === item);
  if (!one) return META;
  const icon = `data:image/svg+xml,${encodeURIComponent(logoSvg(one.logo, { size: 64 }))}`;
  return { ...META, title: { absolute: `${one.name}${one.subtitle ? ` ${one.subtitle}` : ""}: payment` }, icons: { icon, shortcut: icon, apple: icon } };
}
export const dynamic = "force-dynamic";

export default async function PayfxPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  const [{ items: allProducts }, rateInfo, bank, gw, invoiceLinks] = await Promise.all([getProducts(), getRateInfo(), getBankSettings(), gatewayStatus(), getInvoiceLinks()]);
  const usdRate = rateInfo.rate;
  // Pay by invoice link: only services that have a link can be paid here.
  const invoiceMode = invoiceLinks.enabled;
  const products = invoiceMode ? allProducts.filter((i) => linkFor(invoiceLinks, i.id)) : allProducts;
  const items = products.map((i) => ({
    ...i, logoSvg: logoSvg(i.logo), logoTitle: LOGOS[i.logo].title,
    ...(invoiceMode && linkFor(invoiceLinks, i.id)?.amountUsd ? { usd: linkFor(invoiceLinks, i.id)!.amountUsd } : {}),
    ...(invoiceMode && linkFor(invoiceLinks, i.id) ? { payUrl: linkFor(invoiceLinks, i.id)!.url, payLabel: linkFor(invoiceLinks, i.id)!.label || `${i.name}${i.subtitle ? ` ${i.subtitle.toLowerCase()}` : ""}` } : {}),
  }));
  const single = items.find((i) => i.id === item) ?? null;

  if (!items.length) {
    return (
      <section className="container max-w-xl py-16 text-center sm:py-24">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
        <h1 className="mt-4 text-2xl font-bold">All items are paid for</h1>
        <p className="muted mx-auto mt-2 max-w-md">There&apos;s nothing left to pay on this page right now. Thank you! If you were sent an invoice or payment link, use that, or contact us.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/contact" className="btn btn-dark">Contact us</Link>
          <Link href="/" className="btn btn-outline">Home</Link>
        </div>
      </section>
    );
  }

  return (
    <>
    {/* A service's own page shows only that service's branding: no site menu, footer or contact bubble. */}
    {single && (() => {
      const t = serviceTheme(single.logo);
      return <style>{`[data-site-chrome]{display:none!important}body{background:${t.layout === "form-top" ? t.deep : t.soft}!important}`}</style>;
    })()}
    <PayfxCheckout
      items={single ? [single] : items}
      single={Boolean(single)}
      rate={usdRate}
      liveRate={rateInfo.mode === "live" && !rateInfo.fallback ? { refreshSeconds: MARKET_REFRESH_SECONDS } : null}
      currencies={currenciesFor(usdRate)}
      gateways={{
        stripe: { on: gw.stripe.on, currencies: gw.stripe.currencies, publishableKey: gw.stripe.on ? GATEWAYS.stripe.publishableKey() : undefined },
        flutterwave: { on: gw.flutterwave.on, currencies: gw.flutterwave.currencies },
        paystack: { on: gw.paystack.on, currencies: gw.paystack.currencies },
        transfer: { on: TRANSFER_OFFERED && transferAvailable(bank), currencies: ["NGN"] },
      }}
      ready={storeConfigured()}
      theme={single ? serviceTheme(single.logo) : null}
      usdOnly={gw.stripe.on}
      invoiceMode={invoiceMode}
    />
    </>
  );
}
