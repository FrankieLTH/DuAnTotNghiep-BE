export function parseVoucherNumber(text: string, decimal = false): number | undefined {
  const input = text.trim();
  if (!input) return 0;
  if (decimal) {
    if (!/^\d+(?:[.,]\d{1,2})?\s*%?$/.test(input)) return undefined;
    const value = Number(input.replace(/\s*%$/, '').replace(',', '.'));
    return value <= 100 ? value : undefined;
  }

  if (!/^\d+$/.test(input) && !/^\d{1,3}([., \u00a0\u202f])\d{3}(?:\1\d{3})*$/.test(input)) return undefined;
  const value = Number(input.replace(/[.,\s]/g, ''));
  return Number.isSafeInteger(value) ? value : undefined;
}
