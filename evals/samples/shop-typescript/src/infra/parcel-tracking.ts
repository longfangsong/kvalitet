/** parcel tracking in the format of the parcel provider. */
export function trackingUrl(parcelId: string): string {
  return new URLSearchParams({ provider: "parcel", field: "tracking", value: parcelId }).toString();
}
