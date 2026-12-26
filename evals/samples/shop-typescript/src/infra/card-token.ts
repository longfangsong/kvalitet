/** card token in the format of the card provider. */
export function tokenOfCard(card: string): string {
  return new URLSearchParams({ provider: "card", field: "token", value: card }).toString();
}
