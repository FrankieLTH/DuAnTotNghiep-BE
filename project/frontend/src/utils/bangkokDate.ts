// Date-only helpers in Asia/Bangkok (UTC+7, no DST).
// Avoid new Date().toISOString().slice(0, 10): that is UTC and is one day behind
// Vietnam between 00:00 and 06:59.
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function bangkokDateString(date: Date = new Date()): string {
  const map = new Map(parts.formatToParts(date).map((part) => [part.type, part.value]));
  return `${map.get('year')}-${map.get('month')}-${map.get('day')}`;
}

export function addDaysBangkok(days: number, from: Date = new Date()): string {
  return bangkokDateString(new Date(from.getTime() + days * 86400000));
}
