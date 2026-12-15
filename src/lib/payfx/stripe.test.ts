import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

vi.mock("server-only", () => ({}));

let server: Server;
let last: { method?: string; url?: string; body: string; headers: Record<string, unknown> } = { body: "", headers: {} };
let reply: Record<string, unknown> = {};

beforeEach(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      last = { method: req.method, url: req.url, body, headers: req.headers };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.PAYFX_STRIPE_API_BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_x";
});
afterEach(() => { server.close(); });

const order = {
  ref: "PFX1", invoiceNumber: "INV-1", status: "pending", gateway: "stripe", payRef: "PFX1-R1",
  customer: { name: "Ada", email: "ada@example.com", phone: "", company: "" },
  currency: "NGN", rate: 1365, total: 110150, ngnTotal: 110150, createdAt: "", stripeIntent: "pi_123",
  items: [{ id: "monitoring", name: "Sentry", subtitle: "Monitoring", period: "6 months", purpose: "", amount: 110150, ngnAmount: 110150, logo: "sentry" }],
} as never;

describe("stripe gateway", () => {
  it("is on only when both keys are set", async () => {
    const { GATEWAYS } = await import("./gateways");
    expect(GATEWAYS.stripe.configured()).toBe(true);
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    expect(GATEWAYS.stripe.configured()).toBe(false);
  });

  it("creates a card-only intent in kobo with the payment reference", async () => {
    const { GATEWAYS } = await import("./gateways");
    reply = { id: "pi_123", client_secret: "pi_123_secret_abc" };
    const pi = await GATEWAYS.stripe.createIntent(order, "Web Purchase");
    expect(pi).toEqual({ id: "pi_123", clientSecret: "pi_123_secret_abc" });
    const p = new URLSearchParams(last.body);
    expect(last.url).toBe("/v1/payment_intents");
    expect(p.get("amount")).toBe("11015000");
    expect(p.get("currency")).toBe("ngn");
    expect(p.get("payment_method_types[]")).toBe("card");
    expect(p.get("metadata[payRef]")).toBe("PFX1-R1");
    expect(last.headers["idempotency-key"]).toBe("payfx-PFX1-R1");
  });

  it("marks paid only when the intent succeeded for the full amount and this reference", async () => {
    const { GATEWAYS } = await import("./gateways");
    reply = { id: "pi_123", status: "succeeded", currency: "ngn", amount_received: 11015000, created: 1_800_000_000,
      metadata: { payRef: "PFX1-R1" }, latest_charge: { payment_method_details: { card: { brand: "visa", last4: "4242" } } } };
    const ok = await GATEWAYS.stripe.verify(order, "PFX1-R1", "pi_123");
    expect(ok.paid).toBe(true);
    expect(ok.channel).toBe("card visa •••• 4242");
    reply = { ...reply, amount_received: 100 };
    expect((await GATEWAYS.stripe.verify(order, "PFX1-R1", "pi_123")).paid).toBe(false);
    reply = { ...reply, amount_received: 11015000, metadata: { payRef: "OTHER" } };
    expect((await GATEWAYS.stripe.verify(order, "PFX1-R1", "pi_123")).paid).toBe(false);
  });
});
