/** Writes an amount the way customers read it, e.g. "1,234.56 kr". */
function formatMoney(amountInCents: number): string {
  const kronor = String(Math.floor(amountInCents / 100));
  const withSeparators = kronor.replace(/\B(?=(\d{3})+$)/g, ",");
  const ore = String(amountInCents % 100).padStart(2, "0");
  return `${withSeparators}.${ore} kr`;
}

export function receiptBody(orderId: string, amountInCents: number): string {
  return `Thank you for order ${orderId}.\n\nYou paid ${formatMoney(amountInCents)}.\n`;
}
