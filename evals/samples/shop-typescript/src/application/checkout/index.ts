import type { Order } from "../../domain/order.ts";
import { chargeCard } from "./charge-card.ts";
import { reserveStock } from "./reserve-stock.ts";
import { sendReceipt } from "./send-receipt.ts";

/** Turns a basket into a paid order: reserve, charge, then tell the customer. */
export async function startPurchase(order: Order, card: string, email: string): Promise<void> {
  await reserveStock(order);
  const amount = await chargeCard(order, card);
  await sendReceipt(order, amount, email);
}
