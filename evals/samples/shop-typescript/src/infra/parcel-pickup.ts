/** parcel pickup in the format of the parcel provider. */
export function pickupRequest(date: string): string {
  return new URLSearchParams({ provider: "parcel", field: "pickup", value: date }).toString();
}
