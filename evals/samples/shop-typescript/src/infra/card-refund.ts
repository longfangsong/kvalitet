/** card refund in the format of the card provider. */
export function refundRequest(chargeId: string): string {
  return new URLSearchParams({ provider: "card", field: "refund", value: chargeId }).toString();
}
