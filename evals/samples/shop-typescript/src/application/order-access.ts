import type { Order } from "../domain/order.ts";
import { getOrder, writeOrder } from "../infra/order-file.ts";

export class OrderAccess {
  write(file: string, order: Order): void {
    writeOrder(file, order);
  }

  get(file: string): Order {
    return getOrder(file);
  }
}
