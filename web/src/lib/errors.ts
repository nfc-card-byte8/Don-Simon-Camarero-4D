// Traduce los códigos de error de las RPC (ver docs/database.md) a mensajes legibles.
const ES: Record<string, string> = {
  ORDERING_DISABLED: "Ahora mismo no se aceptan pedidos desde la mesa. Pregunta al camarero.",
  INVALID_TABLE: "Este código de mesa no es válido. Pide ayuda al camarero.",
  INVALID_ITEMS: "El pedido no es válido. Revisa el carrito.",
  PRODUCT_UNAVAILABLE: "Algún producto se ha agotado. Revisa el carrito.",
  INVALID_QUANTITY: "Cantidad no válida.",
  TOO_MANY_PENDING_ORDERS: "Hay demasiados pedidos pendientes en esta mesa. Avisa al camarero.",
  FORBIDDEN: "No tienes permiso para hacer esto.",
  ORDER_NOT_FOUND: "Pedido no encontrado.",
  INVALID_TRANSITION: "Ese cambio de estado no está permitido.",
  ORDER_NOT_CONFIRMED: "El pedido aún no está cobrado.",
  ORDER_NOT_PAYABLE: "Este pedido ya no se puede pagar con tarjeta.",
  ORDER_ALREADY_PAID: "Este pedido ya está pagado.",
  ORDER_CANCELLED: "Este pedido caducó o se anuló. Haz un pedido nuevo.",
  AMOUNT_TOO_SMALL: "El importe mínimo para pagar con tarjeta es 0,50 €. Paga en efectivo.",
  INVALID_CHANNEL: "Elige dónde va el pedido: barra, para llevar o una mesa.",
  INVALID_PAYMENT_METHOD: "Forma de pago no válida.",
  TENDERED_TOO_LOW: "El importe entregado es menor que el total.",
  CUSTOMER_NAME_REQUIRED: "Escribe el nombre del cliente.",
};
const EN: Record<string, string> = {
  ORDERING_DISABLED: "Table ordering is closed right now. Please ask the waiter.",
  INVALID_TABLE: "This table code is not valid. Please ask the waiter.",
  INVALID_ITEMS: "The order is not valid. Please check your cart.",
  PRODUCT_UNAVAILABLE: "An item is sold out. Please check your cart.",
  INVALID_QUANTITY: "Invalid quantity.",
  TOO_MANY_PENDING_ORDERS: "Too many pending orders at this table. Please ask the waiter.",
  ORDER_NOT_PAYABLE: "This order can no longer be paid by card.",
  ORDER_ALREADY_PAID: "This order is already paid.",
  ORDER_CANCELLED: "This order expired or was cancelled. Please place a new order.",
  AMOUNT_TOO_SMALL: "Minimum card payment is €0.50. Please pay cash.",
  CUSTOMER_NAME_REQUIRED: "Please enter your name.",
};

export function errorCode(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  return msg;
}

export function friendlyError(e: unknown, lang: "es" | "en" = "es"): string {
  const raw = errorCode(e);
  const code = raw.split(":")[0].trim();
  const dict = lang === "en" ? EN : ES;
  if (dict[code] ?? ES[code]) return (dict[code] ?? ES[code])!;
  // Mensajes ya legibles (p. ej. "El PIN debe tener entre 4 y 8 cifras") se muestran tal cual
  if (lang === "es" && /[a-záéíóúñ]/.test(raw) && raw.includes(" ")) return raw;
  return lang === "en" ? "Something went wrong. Please try again." : `Error: ${raw}`;
}
