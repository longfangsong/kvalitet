export type OrderLine = { sku: string; quantity: number; unitPriceInCents: number };

export type Order = { id: string; lines: OrderLine[] };

export function totalInCents(order: Order): number {
  return order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceInCents, 0);
}
