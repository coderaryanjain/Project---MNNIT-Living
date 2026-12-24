// People type "₹1,350" or "1 350". What isn't a number is passed on, so the server can say so.
export const digits = (text) => text.replace(/[₹,\s]/g, '');

export function toRupees(text) {
  const amount = digits(text);
  if (!amount) return null;
  return /^\d+$/.test(amount) ? Number(amount) : text;
}
