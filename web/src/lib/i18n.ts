"use client";
import { useCallback, useEffect, useState } from "react";

export type Lang = "es" | "en";

const T = {
  es: {
    table: "Mesa",
    menu: "Carta",
    allergens: "Alérgenos",
    allergensInfo: "Consulta los alérgenos de cada plato. Si tienes alguna alergia, avisa al camarero.",
    soldOut: "Agotado",
    add: "Añadir",
    cart: "Tu pedido",
    viewCart: "Ver pedido",
    empty: "Aún no has añadido nada.",
    notes: "Indicaciones (ej. sin cebolla)",
    orderNote: "Nota para el pedido (opcional)",
    total: "Total",
    vatIncluded: "IVA incluido",
    nameLabel: "¿A nombre de quién?",
    namePlaceholder: "Tu nombre",
    nameOptional: "opcional",
    nameHint: "Solo para saber a quién llevar el pedido.",
    nameRequiredCard: "Escribe tu nombre para pagar con tarjeta.",
    forName: "A nombre de",
    howPay: "¿Cómo quieres pagar?",
    cash: "Efectivo",
    cashHint: "Pagas al camarero / en caja",
    card: "Tarjeta, Google Pay o Apple Pay",
    cardHint: "Pago seguro desde tu móvil",
    send: "Enviar pedido",
    sending: "Enviando…",
    myOrders: "Mis pedidos",
    closed: "Ahora mismo no se aceptan pedidos desde la mesa. Puedes consultar la carta y pedir al camarero.",
    invalidTable: "Este código de mesa no es válido",
    invalidTableHint: "Pide ayuda al camarero o vuelve a escanear el código QR de tu mesa.",
    order: "Pedido",
    backToMenu: "Volver a la carta",
    orderMore: "Pedir algo más",
    st_pending_cash: "Pedido enviado. Paga en efectivo al camarero o en caja; al confirmar el pago pasará a cocina.",
    st_pending_card: "Falta el pago. Completa el pago para enviar tu pedido a cocina.",
    st_confirmed: "¡Pagado! Tu pedido está en cocina.",
    st_ready: "¡Tu pedido está listo! Enseguida te lo llevamos.",
    st_served: "Servido. ¡Que aproveche!",
    st_cancelled: "Pedido anulado. Si tienes dudas, pregunta al camarero.",
    status_pending: "Pendiente de pago",
    status_confirmed: "En cocina",
    status_ready: "Listo",
    status_served: "Servido",
    status_cancelled: "Anulado",
    pay: "Pagar",
    paying: "Procesando pago…",
    payOther: "O paga con tarjeta",
    paymentProcessing: "Confirmando el pago…",
    demoCard: "Pagar (simulación de la demo)",
    refunded: "El pedido caducó antes del pago y se ha devuelto el importe.",
    serial: "Nº comanda",
    qty: "Cant.",
    remove: "Quitar",
    close: "Cerrar",
    lastUpdate: "Se actualiza solo",
  },
  en: {
    table: "Table",
    menu: "Menu",
    allergens: "Allergens",
    allergensInfo: "Check each dish's allergens. If you have any allergy, please tell the waiter.",
    soldOut: "Sold out",
    add: "Add",
    cart: "Your order",
    viewCart: "View order",
    empty: "You haven't added anything yet.",
    notes: "Requests (e.g. no onion)",
    orderNote: "Note for the order (optional)",
    total: "Total",
    vatIncluded: "VAT included",
    nameLabel: "Name for the order",
    namePlaceholder: "Your name",
    nameOptional: "optional",
    nameHint: "Just so we know who to bring the order to.",
    nameRequiredCard: "Enter your name to pay by card.",
    forName: "Name",
    howPay: "How would you like to pay?",
    cash: "Cash",
    cashHint: "Pay the waiter / at the counter",
    card: "Card, Google Pay or Apple Pay",
    cardHint: "Secure payment from your phone",
    send: "Place order",
    sending: "Sending…",
    myOrders: "My orders",
    closed: "Table ordering is closed right now. You can browse the menu and order with the waiter.",
    invalidTable: "This table code is not valid",
    invalidTableHint: "Ask the waiter for help or scan your table's QR code again.",
    order: "Order",
    backToMenu: "Back to menu",
    orderMore: "Order something else",
    st_pending_cash: "Order sent. Pay cash to the waiter or at the counter; once paid it goes to the kitchen.",
    st_pending_card: "Payment pending. Complete the payment to send your order to the kitchen.",
    st_confirmed: "Paid! Your order is in the kitchen.",
    st_ready: "Your order is ready! It's on its way.",
    st_served: "Served. Enjoy your meal!",
    st_cancelled: "Order cancelled. If in doubt, ask the waiter.",
    status_pending: "Awaiting payment",
    status_confirmed: "In the kitchen",
    status_ready: "Ready",
    status_served: "Served",
    status_cancelled: "Cancelled",
    pay: "Pay",
    paying: "Processing payment…",
    payOther: "Or pay by card",
    paymentProcessing: "Confirming payment…",
    demoCard: "Pay (demo simulation)",
    refunded: "The order expired before payment and the amount has been refunded.",
    serial: "Order no.",
    qty: "Qty",
    remove: "Remove",
    close: "Close",
    lastUpdate: "Updates automatically",
  },
} as const;

export type Dict = { [K in keyof (typeof T)["es"]]: string };

export function useLang() {
  const [lang, setLangState] = useState<Lang>("es");
  useEffect(() => {
    const saved = localStorage.getItem("dsc-lang") as Lang | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia leída del navegador tras montar
    setLangState(saved ?? (navigator.language?.toLowerCase().startsWith("es") ? "es" : navigator.language ? "en" : "es"));
  }, []);
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem("dsc-lang", l);
    setLangState(l);
  }, []);
  return { lang, setLang, t: T[lang] as Dict };
}

/** Elige el texto en el idioma pedido con respaldo al español. */
export function pick(lang: Lang, es: string | null | undefined, en: string | null | undefined): string {
  return (lang === "en" ? en || es : es) ?? "";
}
