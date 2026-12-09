/** "Rs 2,500" (integer rupees). */
export function formatRs(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}Rs ${Math.abs(Math.round(amount)).toLocaleString("en-US")}`;
}

/** "+Rs 200" / "-Rs 100" / "" for a variant price modifier. */
export function formatModifier(amount: number): string {
  if (!amount) return "";
  return `${amount > 0 ? "+" : "-"}Rs ${Math.abs(amount).toLocaleString("en-US")}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
