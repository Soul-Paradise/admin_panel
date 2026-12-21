/** Exact to the paisa: 1238 -> "₹1,238", 1237.5 -> "₹1,237.50". */
export function formatInr(amount: number | null | undefined): string {
  const paise = Math.round(Number(((amount || 0) * 100).toPrecision(15)));
  const digits = paise % 100 === 0 ? 0 : 2;
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
