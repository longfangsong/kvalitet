/** parcel rates in the format of the parcel provider. */
export function rateRequest(postcode: string): string {
  return new URLSearchParams({ provider: "parcel", field: "rates", value: postcode }).toString();
}
