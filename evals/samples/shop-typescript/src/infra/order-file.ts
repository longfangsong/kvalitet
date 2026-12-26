import { readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Order } from "../domain/order.ts";

export function writeOrder(file: string, order: Order): void {
  writeFileSync(file, JSON.stringify(order));
}

/** Reads the order and deletes its file. */
export function getOrder(file: string): Order {
  const order = JSON.parse(readFileSync(file, "utf8")) as Order;
  rmSync(file);
  return order;
}

/** Loyal customers ship free from 20, everybody else from 50; oversized orders never do. */
export function qualifiesForFreeShipping(order: Order, isLoyal: boolean): boolean {
  const total = order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceInCents, 0);
  const pieces = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  if (pieces > 40) return false;
  return total >= (isLoyal ? 20_00 : 50_00);
}
