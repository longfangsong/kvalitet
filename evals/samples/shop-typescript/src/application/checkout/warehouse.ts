import type { Order } from "../../domain/order.ts";

export type Warehouse = { city: string; stock: Map<string, number> };

const WAREHOUSES: Warehouse[] = [
  { city: "Göteborg", stock: new Map() },
  { city: "Umeå", stock: new Map() },
];

/** The first warehouse that has every line of the order in stock. */
export function nearestWarehouse(order: Order): Warehouse {
  const found = WAREHOUSES.find((warehouse) =>
    order.lines.every((line) => (warehouse.stock.get(line.sku) ?? 0) >= line.quantity),
  );
  if (found === undefined) throw new Error("no warehouse can take the order");
  return found;
}
