/** 123456 becomes "1,234.56 kr". */
function priceText(cents: number): string {
  const whole = Math.floor(cents / 100).toString();
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  const rest = (cents % 100).toString().padStart(2, "0");
  return `${grouped}.${rest} kr`;
}

export function labelFor(address: string, cents: number): string {
  return `^XA^FO50,50^FD${address}^FS^FO50,90^FD${priceText(cents)}^FS^XZ`;
}
