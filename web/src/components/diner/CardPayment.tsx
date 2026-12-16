"use client";
import { useEffect, useMemo, useState } from "react";
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { api } from "@/lib/api";
import { IS_DEMO, STRIPE_PUBLISHABLE_KEY } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import { money } from "@/lib/format";
import type { Dict, Lang } from "@/lib/i18n";
import { ErrorBox, Spinner } from "@/components/ui";

let stripePromise: Promise<Stripe | null> | null = null;
const getStripe = () => (stripePromise ??= loadStripe(STRIPE_PUBLISHABLE_KEY));

interface Props {
  orderId: string;
  token: string;
  amount: number;
  lang: Lang;
  t: Dict;
  onPaid: () => void;
}

/**
 * Pago con Google Pay / Apple Pay (Express Checkout) o tarjeta (Payment Element).
 * El PaymentIntent lo crea la Edge Function create-payment-intent (backend, docs/api.md);
 * el webhook de Stripe confirma el pedido y aquí sólo esperamos a ver 'confirmed'.
 */
export default function CardPayment(props: Props) {
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancel = false;
    api.createCardIntent(props.orderId, props.token).then(
      (r) => !cancel && setSecret(r.client_secret),
      (e) => !cancel && setError(friendlyError(e, props.lang)),
    );
    return () => {
      cancel = true;
    };
  }, [props.orderId, props.token, props.lang]);

  // Si Stripe.js no carga (bloqueador de anuncios, sin red, o la clave publicable
  // no es válida: p. ej. se pegó la sk_ en vez de la pk_), useStripe() se queda en
  // null y el botón «Pagar» sale gris sin explicación. Mostramos el motivo.
  useEffect(() => {
    if (IS_DEMO) return;
    let cancel = false;
    getStripe().then(
      (s) => !cancel && !s && setError(props.lang === "es" ? "No se pudo cargar Stripe." : "Could not load Stripe."),
      (e: unknown) =>
        !cancel &&
        setError(
          `${props.lang === "es" ? "No se pudo cargar el pago con tarjeta" : "Could not load card payment"}: ${e instanceof Error ? e.message : String(e)}`,
        ),
    );
    return () => {
      cancel = true;
    };
  }, [props.lang]);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!secret) return <div className="flex justify-center py-6 text-muted"><Spinner /></div>;
  if (IS_DEMO) return <DemoPay {...props} />;

  return (
    <Elements
      stripe={getStripe()}
      options={{
        clientSecret: secret,
        locale: props.lang,
        appearance: { theme: "stripe", variables: { colorPrimary: "#b4401a", borderRadius: "12px", fontFamily: "Inter, system-ui, sans-serif" } },
      }}
    >
      <StripeForm {...props} />
    </Elements>
  );
}

function StripeForm({ t, amount, onPaid, lang }: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expressReady, setExpressReady] = useState(false);
  const returnUrl = useMemo(() => (typeof window !== "undefined" ? window.location.href.split("?")[0] : ""), []);

  async function confirm() {
    if (!stripe || !elements) return;
    setBusy(true);
    setError("");
    const fail = (msg?: string) => {
      setError(msg || (lang === "es" ? "No se pudo completar el pago" : "Payment failed"));
      setBusy(false);
    };
    try {
      // Elements se creó con el clientSecret del PaymentIntent: NO se pasa clientSecret
      // aquí. Si se pasa, Stripe.js lo trata como flujo «diferido», exige elements.submit()
      // y lanza un IntegrationError: el botón se quedaba en «Procesando pago…» para siempre.
      const { error: err } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: returnUrl },
        redirect: "if_required",
      });
      if (err) return fail(err.message);
      onPaid();
    } catch (e) {
      // Errores de integración o de red: se muestran en vez de dejar el spinner colgado.
      fail(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">{t.pay}</span>
        <span className="text-xl font-bold">{money(amount)}</span>
      </div>
      <ExpressCheckoutElement
        onReady={(e) => setExpressReady(!!e.availablePaymentMethods)}
        onConfirm={confirm}
        options={{ buttonHeight: 48, paymentMethods: { googlePay: "always", applePay: "always", link: "never", amazonPay: "never", paypal: "never" } }}
      />
      {expressReady && <p className="text-center text-xs text-muted">{t.payOther}</p>}
      <PaymentElement
        options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never" } }}
        onLoadError={(e) => setError(e.error?.message ?? (lang === "es" ? "No se pudo cargar el formulario de pago" : "Could not load the payment form"))}
      />
      <ErrorBox>{error}</ErrorBox>
      <button onClick={confirm} disabled={!stripe || busy} className="btn-primary w-full py-4 text-base">
        {busy ? (<><Spinner className="size-4" /> {t.paying}</>) : `${t.pay} ${money(amount)}`}
      </button>
    </div>
  );
}

function DemoPay({ orderId, t, amount, onPaid }: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">{t.pay}</span>
        <span className="text-xl font-bold">{money(amount)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 opacity-80">
        <div className="rounded-xl bg-black py-3 text-center text-sm font-semibold text-white">G Pay</div>
        <div className="rounded-xl bg-black py-3 text-center text-sm font-semibold text-white"> Pay</div>
      </div>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          onPaid();
          await api.demoPayCard?.(orderId);
        }}
        className="btn-primary w-full py-4 text-base"
      >
        {busy ? (<><Spinner className="size-4" /> {t.paying}</>) : t.demoCard}
      </button>
    </div>
  );
}
