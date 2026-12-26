import { now } from "../infra/clock.ts";
import { totalInCents, type Order } from "./order.ts";

/** In December, orders over 100 are 10% off. */
export function discountInCents(order: Order): number {
  const total = totalInCents(order);
  return now().getMonth() === 11 && total > 100_00 ? Math.round(total * 0.1) : 0;
}
