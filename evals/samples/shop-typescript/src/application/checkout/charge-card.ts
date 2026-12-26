import { discountInCents } from "../../domain/discount.ts";
import { totalInCents, type Order } from "../../domain/order.ts";

export async function chargeCard(order: Order, card: string): Promise<number> {
  const amount = totalInCents(order) - discountInCents(order);
  await fetch("https://pay.example/charges", { method: "POST", body: JSON.stringify({ card, amount }) });
  return amount;
}
