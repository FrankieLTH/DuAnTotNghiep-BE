export const onlineStay = (type?: string | null): 'overnight' | 'fullday' =>
  type === 'overnight' ? 'overnight' : 'fullday';

export function followingDate(date: string): string {
  if (!date) return '';
  const next = new Date(Date.parse(date + 'T00:00:00Z') + 86400000);
  return Number.isNaN(next.getTime()) ? '' : next.toISOString().slice(0, 10);
}
