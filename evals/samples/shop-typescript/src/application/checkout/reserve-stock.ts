import type { Order } from "../../domain/order.ts";
import type { Warehouse } from "./warehouse.ts";
import { nearestWarehouse } from "./warehouse.ts";

export async function reserveStock(order: Order): Promise<Warehouse> {
  const warehouse = nearestWarehouse(order);
  for (const line of order.lines) warehouse.stock.set(line.sku, (warehouse.stock.get(line.sku) ?? 0) - line.quantity);
  return warehouse;
}
