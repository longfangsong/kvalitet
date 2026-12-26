/** card errors in the format of the card provider. */
export function cardErrorText(code: string): string {
  return new URLSearchParams({ provider: "card", field: "errors", value: code }).toString();
}
