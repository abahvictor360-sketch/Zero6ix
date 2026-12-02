import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { setProductsActive } from "./admin-store";
import { PRODUCTS_TAG } from "./products";
import type { PayfxOrder } from "./store";

/**
 * Checkout items are one-off funding needs: once an order containing an item
 * is paid, the item comes off the checkout page so only unpaid items remain.
 * Setting the order back to unpaid puts its items back. Never throws.
 */
async function setItems(order: Pick<PayfxOrder, "items">, active: boolean) {
  try {
    const changed = await setProductsActive(order.items.map((l) => l.id), active);
    if (changed.length) {
      try {
        revalidateTag(PRODUCTS_TAG);
        revalidatePath("/checkout");
      } catch {
        // Called while rendering a page: the product list refreshes within a minute anyway.
      }
    }
    return changed;
  } catch (e) {
    console.error(`[payfx] could not ${active ? "restore" : "remove"} paid items`, e);
    return [];
  }
}

export const removePaidItems = (order: Pick<PayfxOrder, "items">) => setItems(order, false);
export const restoreItems = (order: Pick<PayfxOrder, "items">) => setItems(order, true);

/**
 * Everything that happens once an order is paid, whichever way it was paid:
 * paid items come off checkout, the customer gets their receipts (one PDF per
 * service when they paid for several, plus one for the whole order) and the
 * team is told. Never throws.
 */
export async function onOrderPaid(order: PayfxOrder, opts: { skipTeamEmail?: boolean } = {}): Promise<string[]> {
  const removed = await removePaidItems(order);
  try {
    const [{ sendEmail }, { renderPayfxDocument, documentNumber }, { money, gatewayName }, { publicSiteUrl }, { adminEmails }, { site }] = await Promise.all([
      import("@/lib/email"), import("./pdf"), import("./catalog"), import("./site-url"), import("./admin-auth"), import("@/lib/site"),
    ]);
    const base = await publicSiteUrl().catch(() => (process.env.NEXT_PUBLIC_SITE_URL ?? site.url).replace(/\/$/, ""));
    const pdf = (q: string) => `${base}/checkout/invoice/${order.ref}/pdf?${q}`;
    const many = order.items.length > 1;

    // Receipt PDFs: one per service (when several), plus the whole-order receipt.
    // Every service gets its own receipt with its own logo; several services also get a whole-order receipt.
    const docs = await Promise.all([
      ...order.items.map((l) => renderPayfxDocument(order, { kind: "receipt", brand: "item", itemId: l.id })),
      ...(many ? [renderPayfxDocument(order, { kind: "receipt", brand: "webpurchase" })] : []),
    ].map((p) => p.catch(() => null)));
    const attachments = docs.filter(Boolean).map((d) => ({ filename: d!.filename, content: Buffer.from(d!.bytes) }));

    const links = [
      ...order.items.map((l, i) => ({
        label: `Receipt ${documentNumber(order, "receipt", many ? i : undefined)}: ${l.name}${l.subtitle ? ` (${l.subtitle})` : ""}, ${money(l.amount, order.currency)}`,
        url: pdf(`doc=receipt&brand=item&item=${encodeURIComponent(l.id)}`),
      })),
      ...(many ? [{ label: `Receipt ${documentNumber(order, "receipt")}: whole order, ${money(order.total, order.currency)}`, url: pdf("doc=receipt&brand=webpurchase") }] : []),
    ];

    const first = order.customer.name.split(" ")[0] || "there";
    await Promise.allSettled([
      sendEmail({
        to: order.customer.email,
        subject: `Payment received: ${order.invoiceNumber} (${money(order.total, order.currency)})`,
        heading: `Payment received. Thank you, ${first}!`,
        paragraphs: [
          `We've received your payment of ${money(order.total, order.currency)} for invoice ${order.invoiceNumber}.`,
          many
            ? `You paid for ${order.items.length} services, so there's a separate receipt for each one, plus one for the whole order. They're attached and linked below.`
            : "Your receipt is attached and linked below.",
          `You can also sign in at ${base}/account with this email address to see your services and download receipts any time.`,
        ],
        links,
        attachments,
        cta: { label: "View my services", url: `${base}/account` },
      }),
      opts.skipTeamEmail ? Promise.resolve(false) : sendEmail({
        to: [...new Set([...adminEmails(), (process.env.CONTACT_FORM_TO ?? "").trim()].filter(Boolean))],
        subject: `Paid: ${order.invoiceNumber} ${money(order.total, order.currency)} from ${order.customer.name}`,
        heading: "New payment received",
        paragraphs: [
          `${order.customer.name} (${order.customer.email}) paid ${money(order.total, order.currency)} for invoice ${order.invoiceNumber} via ${gatewayName(order.gateway)}${order.channel ? ` (${order.channel})` : ""}.`,
          `Services: ${order.items.map((l) => (l.subtitle ? `${l.name} (${l.subtitle})` : l.name)).join(", ")}.`,
        ],
        cta: { label: "Open order", url: `${base}/checkout-admin/orders/${order.ref}` },
      }),
    ]);
  } catch (e) {
    console.error("[payfx] paid-order emails failed", e);
  }
  return removed;
}
