import type { Order } from "../../domain/order.ts";
import { receiptBody } from "../../infra/receipt-mail.ts";

export async function sendReceipt(order: Order, amountInCents: number, email: string): Promise<void> {
  await fetch("https://mail.example/send", {
    method: "POST",
    body: JSON.stringify({ to: email, text: receiptBody(order.id, amountInCents) }),
  });
}
