const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** $12,345 / -$1,200 */
export function formatMoney(value: number): string {
  return usd.format(value);
}

/** +$1,200 / -$1,200 / $0 */
export function formatSignedMoney(value: number): string {
  return value > 0 ? `+${usd.format(value)}` : usd.format(value);
}

/** +2 / −5 / 0 */
export function formatDelta(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}
