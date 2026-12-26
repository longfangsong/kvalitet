/** card webhook in the format of the card provider. */
export function chargeIdInWebhook(payload: string): string {
  return new URLSearchParams({ provider: "card", field: "webhook", value: payload }).toString();
}
