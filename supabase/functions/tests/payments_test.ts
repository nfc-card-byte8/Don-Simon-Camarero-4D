// Pruebas de los flujos de pago contra un Postgres real con las migraciones
// aplicadas (lo prepara scripts/test-functions.sh) y un Stripe simulado.
//
//   scripts/test-functions.sh        (no como root, igual que test-db.sh)
//
// Las consultas de PgPaymentsDb son las mismas que hace SupabasePaymentsDb vía
// PostgREST, ejecutadas con el rol service_role, así que también se prueban
// los permisos que necesitan las Edge Functions.

import postgres from "npm:postgres@3.4.7";
import Stripe from "npm:stripe@23.3.0";
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  handleCreatePaymentIntent,
  handleStripeEvent,
  type OrderForPayment,
  PI_SOURCE,
  type PaymentIntentLike,
  type PaymentsDb,
  type PaymentsStripe,
  type StripeEventLike,
  type StripePaymentRow,
} from "../_shared/payments.ts";
import { ApiError } from "../_shared/http.ts";

const sql = postgres({
  host: Deno.env.get("PGHOST"),
  port: Number(Deno.env.get("PGPORT") ?? 5432),
  user: "postgres",
  database: "postgres",
  max: 4,
  onnotice: () => {},
});

// ---------------------------------------------------------------------------
// Adaptador de BD equivalente al de producción, como service_role
// ---------------------------------------------------------------------------
function asService<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`set local role service_role`;
    return await fn(tx);
  }) as Promise<T>;
}

class PgPaymentsDb implements PaymentsDb {
  getOrder(orderId: string, tableToken: string) {
    return asService(async (tx) => {
      const r = await tx`select * from public.get_order_status(${orderId}::uuid, ${tableToken})`;
      return (r[0] as unknown as OrderForPayment) ?? null;
    });
  }
  listStripePayments(orderId: string) {
    return asService(async (tx) =>
      (await tx`select provider_ref, status::text from public.payments
                where order_id = ${orderId} and provider = 'stripe' order by created_at desc`) as unknown as StripePaymentRow[]
    );
  }
  registerCardPayment(orderId: string, pi: string) {
    return asService(async (tx) => {
      const r = await tx`select public.register_card_payment(${orderId}::uuid, ${pi}) as amount`;
      return r[0].amount as number;
    });
  }
  async confirmCardPayment(pi: string, amount: number, raw: Record<string, unknown>) {
    await asService((tx) => tx`select public.confirm_card_payment(${pi}, ${amount}, ${tx.json(raw as postgres.JSONValue)})`);
  }
  async failCardPayment(pi: string, raw: Record<string, unknown>) {
    await asService((tx) => tx`select public.fail_card_payment(${pi}, ${tx.json(raw as postgres.JSONValue)})`);
  }
  async markRefunded(pi: string, raw: Record<string, unknown>) {
    await asService((tx) =>
      tx`update public.payments set status = 'refunded', raw = ${tx.json(raw as postgres.JSONValue)}
         where provider_ref = ${pi} and status <> 'succeeded'`
    );
  }
}

// ---------------------------------------------------------------------------
// Stripe simulado
// ---------------------------------------------------------------------------
class FakeStripe implements PaymentsStripe {
  intents = new Map<string, PaymentIntentLike>();
  byKey = new Map<string, string>();
  refunds: string[] = [];
  seq = 0;

  createPaymentIntent(p: { amount: number; currency: string; orderId: string; idempotencyKey: string }) {
    const existing = this.byKey.get(p.idempotencyKey);
    if (existing) return Promise.resolve({ ...this.intents.get(existing)! });
    const id = `pi_test_${++this.seq}`;
    const pi: PaymentIntentLike = {
      id,
      amount: p.amount,
      currency: p.currency,
      status: "requires_payment_method",
      client_secret: `${id}_secret_x`,
      metadata: { source: PI_SOURCE, order_id: p.orderId },
    };
    this.intents.set(id, pi);
    this.byKey.set(p.idempotencyKey, id);
    return Promise.resolve({ ...pi });
  }
  retrievePaymentIntent(id: string) {
    return Promise.resolve({ ...this.intents.get(id)! });
  }
  cancelPaymentIntent(id: string) {
    this.intents.get(id)!.status = "canceled";
    return Promise.resolve();
  }
  refundPaymentIntent(id: string) {
    if (this.refunds.includes(id)) throw new Error("charge_already_refunded");
    this.refunds.push(id);
    return Promise.resolve();
  }
  /** Simula que el comensal paga con Google Pay. */
  pay(id: string) {
    const pi = this.intents.get(id)!;
    pi.status = "succeeded";
    pi.amount_received = pi.amount;
  }
  event(type: string, id: string): StripeEventLike {
    return { id: `evt_${++this.seq}`, type, livemode: false, data: { object: { ...this.intents.get(id)! } } };
  }
}

const quiet = { info: () => {}, error: () => {} };
const db = new PgPaymentsDb();

// ---------------------------------------------------------------------------
// Helpers de datos
// ---------------------------------------------------------------------------
async function tableToken(number: number): Promise<string> {
  const r = await sql`select token from public.tables where number = ${number}`;
  return r[0].token;
}

async function newOrder(method: "cash" | "card", table = 1): Promise<{ id: string; token: string; total: number }> {
  const token = await tableToken(table);
  const items = await sql`select id from public.products where name_es in ('Caña', 'Patatas bravas') order by name_es`;
  const r = await sql.begin(async (tx) => {
    await tx`set local role anon`;
    return await tx`select * from public.create_order(${token}, ${method}::public.payment_method,
      ${tx.json(items.map((i) => ({ product_id: i.id, quantity: 2 })))}, null, 'Ana')`;
  });
  return { id: r[0].order_id, token, total: r[0].total_cents };
}

async function orderRow(id: string) {
  return (await sql`select status::text, serial, service_date, daily_number from public.orders where id = ${id}`)[0];
}

// Borra pedidos entre pruebas para que el antispam por mesa no interfiera.
async function reset() {
  await sql`truncate public.print_jobs, public.payments, public.order_items, public.orders, public.daily_counters cascade`;
}

// ---------------------------------------------------------------------------
// Pruebas
// ---------------------------------------------------------------------------
Deno.test({
  name: "pagos",
  sanitizeResources: false,
  sanitizeOps: false,
  async fn(t) {
    await t.step("crear PaymentIntent: importe del servidor y registro en payments", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      assertEquals(o.total, 2 * 200 + 2 * 550);
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      assertEquals(res.amount_cents, o.total);
      assertEquals(res.currency, "eur");
      assert(res.client_secret.startsWith(res.payment_intent_id));
      const rows = await db.listStripePayments(o.id);
      assertEquals([...rows], [{ provider_ref: res.payment_intent_id, status: "pending" }]);
    });

    await t.step("recargar la página reutiliza el mismo PaymentIntent", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const a = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      const b = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      assertEquals(a.payment_intent_id, b.payment_intent_id);
      assertEquals(stripe.intents.size, 1);
    });

    await t.step("validaciones de create-payment-intent", async () => {
      await reset();
      const stripe = new FakeStripe();
      const card = await newOrder("card");
      const cash = await newOrder("cash");
      const code = async (body: unknown) => {
        const e = await assertRejects(() => handleCreatePaymentIntent(db, stripe, body), ApiError);
        return `${e.status} ${e.code}`;
      };
      assertEquals(await code(null), "400 INVALID_REQUEST");
      assertEquals(await code({ order_id: "x", table_token: card.token }), "400 INVALID_REQUEST");
      assertEquals(await code({ order_id: card.id, table_token: await tableToken(2) }), "404 ORDER_NOT_FOUND");
      assertEquals(await code({ order_id: cash.id, table_token: cash.token }), "409 ORDER_NOT_PAYABLE");
      await sql`update public.orders set status = 'cancelled' where id = ${card.id}`;
      assertEquals(await code({ order_id: card.id, table_token: card.token }), "409 ORDER_CANCELLED");
      assertEquals(stripe.intents.size, 0);
    });

    await t.step("webhook succeeded: confirma, asigna serie y encola impresión (idempotente)", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      stripe.pay(res.payment_intent_id);
      const ev = stripe.event("payment_intent.succeeded", res.payment_intent_id);
      assertEquals(await handleStripeEvent(db, stripe, ev, quiet), "confirmed");
      assertEquals(await handleStripeEvent(db, stripe, ev, quiet), "confirmed"); // Stripe reenvía
      const row = await orderRow(o.id);
      assertEquals(row.status, "confirmed");
      assertEquals(row.daily_number, 1);
      assert(/^\d{2}\/\d{2}\/\d{4}\/1$/.test(row.serial), row.serial);
      const jobs = await sql`select count(*)::int as n from public.print_jobs where order_id = ${o.id}`;
      assertEquals(jobs[0].n, 1);
      const pay = await sql`select status::text, raw from public.payments where order_id = ${o.id}`;
      assertEquals(pay[0].status, "succeeded");
      assertEquals(pay[0].raw.payment_intent, res.payment_intent_id);
      // Ya pagado: no se crea otro PaymentIntent
      const e = await assertRejects(
        () => handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token }),
        ApiError,
      );
      assertEquals(e.code, "ORDER_ALREADY_PAID");
    });

    await t.step("webhook payment_failed: el pedido sigue pendiente y se puede reintentar", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      assertEquals(await handleStripeEvent(db, stripe, stripe.event("payment_intent.payment_failed", res.payment_intent_id), quiet), "failed");
      assertEquals((await orderRow(o.id)).status, "pending");
      assertEquals((await db.listStripePayments(o.id))[0].status, "failed");
      // El mismo PI sigue siendo pagable (requires_payment_method): se reutiliza
      const again = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      assertEquals(again.payment_intent_id, res.payment_intent_id);
      stripe.pay(res.payment_intent_id);
      assertEquals(await handleStripeEvent(db, stripe, stripe.event("payment_intent.succeeded", res.payment_intent_id), quiet), "confirmed");
      assertEquals((await orderRow(o.id)).status, "confirmed");
    });

    await t.step("PI cancelado: se crea uno nuevo", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const a = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      await stripe.cancelPaymentIntent(a.payment_intent_id);
      await handleStripeEvent(db, stripe, stripe.event("payment_intent.canceled", a.payment_intent_id), quiet);
      const b = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      assert(a.payment_intent_id !== b.payment_intent_id);
      assertEquals((await db.listStripePayments(o.id)).length, 2);
    });

    await t.step("pago de un pedido ya caducado: se reembolsa solo y no se numera", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      await sql`update public.orders set created_at = now() - interval '2 hours' where id = ${o.id}`;
      await sql`select public.expire_stale_card_orders()`;
      stripe.pay(res.payment_intent_id);
      const ev = stripe.event("payment_intent.succeeded", res.payment_intent_id);
      assertEquals(await handleStripeEvent(db, stripe, ev, quiet), "refunded");
      assertEquals(stripe.refunds, [res.payment_intent_id]);
      const row = await orderRow(o.id);
      assertEquals(row.status, "cancelled");
      assertEquals(row.serial, null);
      assertEquals((await db.listStripePayments(o.id))[0].status, "refunded");
      const jobs = await sql`select count(*)::int as n from public.print_jobs`;
      assertEquals(jobs[0].n, 0);
    });

    await t.step("webhook repetido tras anular el dueño un pedido cobrado: no reembolsa", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: o.id, table_token: o.token });
      stripe.pay(res.payment_intent_id);
      const ev = stripe.event("payment_intent.succeeded", res.payment_intent_id);
      await handleStripeEvent(db, stripe, ev, quiet);
      await sql`update public.orders set status = 'cancelled' where id = ${o.id}`;
      assertEquals(await handleStripeEvent(db, stripe, ev, quiet), "ignored");
      assertEquals(stripe.refunds, []);
    });

    await t.step("si falta la fila de payments, el webhook la recupera desde metadata", async () => {
      await reset();
      const stripe = new FakeStripe();
      const o = await newOrder("card");
      const pi = await stripe.createPaymentIntent({ amount: o.total, currency: "eur", orderId: o.id, idempotencyKey: "k" });
      stripe.pay(pi.id);
      assertEquals(await handleStripeEvent(db, stripe, stripe.event("payment_intent.succeeded", pi.id), quiet), "confirmed");
      assertEquals((await orderRow(o.id)).status, "confirmed");
    });

    await t.step("eventos ajenos se ignoran", async () => {
      const stripe = new FakeStripe();
      const foreign: StripeEventLike = {
        id: "evt_x",
        type: "payment_intent.succeeded",
        data: { object: { id: "pi_other", amount: 100, currency: "eur", status: "succeeded", metadata: {} } },
      };
      assertEquals(await handleStripeEvent(db, stripe, foreign, quiet), "ignored");
      assertEquals(await handleStripeEvent(db, stripe, { ...foreign, type: "charge.refunded" }, quiet), "ignored");
    });

    await t.step("efectivo y tarjeta comparten la numeración diaria sin huecos", async () => {
      await reset();
      const stripe = new FakeStripe();
      const cash = await newOrder("cash", 1);
      const card = await newOrder("card", 2);
      const abandoned = await newOrder("card", 3); // nunca se paga: no consume número
      await handleCreatePaymentIntent(db, stripe, { order_id: abandoned.id, table_token: abandoned.token });
      const res = await handleCreatePaymentIntent(db, stripe, { order_id: card.id, table_token: card.token });
      stripe.pay(res.payment_intent_id);
      await handleStripeEvent(db, stripe, stripe.event("payment_intent.succeeded", res.payment_intent_id), quiet);
      // Cajero confirma el efectivo
      const cashier = await createCashier();
      await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claim.sub', ${cashier}, true)`;
        await tx`set local role authenticated`;
        await tx`select public.confirm_cash_payment(${cash.id}::uuid, 'Luis')`;
      });
      assertEquals((await orderRow(card.id)).daily_number, 1);
      assertEquals((await orderRow(cash.id)).daily_number, 2);
      assertEquals((await orderRow(abandoned.id)).serial, null);
    });

    await sql.end();
  },
});

async function createCashier(): Promise<string> {
  const id = crypto.randomUUID();
  await sql`insert into auth.users (id, email) values (${id}, 'caja@test.local')`;
  await sql`insert into public.staff_profiles (user_id, full_name, role) values (${id}, 'Caja', 'cashier')`;
  return id;
}

// ---------------------------------------------------------------------------
// Firma del webhook con el SDK real de Stripe (sin red)
// ---------------------------------------------------------------------------
Deno.test("firma del webhook: válida se acepta, manipulada se rechaza", async () => {
  const stripe = new Stripe("sk_test_dummy", { httpClient: Stripe.createFetchHttpClient() });
  const crypto = Stripe.createSubtleCryptoProvider();
  const secret = "whsec_test_secret";
  const payload = JSON.stringify({ id: "evt_1", object: "event", type: "payment_intent.succeeded", data: { object: {} } });
  const header = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret, cryptoProvider: crypto });
  const ev = await stripe.webhooks.constructEventAsync(payload, header, secret, undefined, crypto);
  assertEquals(ev.id, "evt_1");
  await assertRejects(() =>
    stripe.webhooks.constructEventAsync(payload.replace("evt_1", "evt_2"), header, secret, undefined, crypto)
  );
  await assertRejects(() => stripe.webhooks.constructEventAsync(payload, header, "whsec_otro", undefined, crypto));
});
