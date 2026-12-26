/** parcel weight in the format of the parcel provider. */
export function weightField(grams: string): string {
  return new URLSearchParams({ provider: "parcel", field: "weight", value: grams }).toString();
}
