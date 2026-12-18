const vietnamTimeZone = 'Asia/Ho_Chi_Minh';

const calendarDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: vietnamTimeZone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const clockTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: vietnamTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

type DateValue = string | Date | null | undefined;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const localStamp = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const zonedStamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

function validCalendarDay(value: string): boolean {
  const candidate = new Date(value + 'T00:00:00Z');
  return !value.startsWith('0000') && !Number.isNaN(candidate.getTime()) && candidate.toISOString().slice(0, 10) === value;
}

function timestamp(value: string | Date): Date {
  if (typeof value === 'string' && localStamp.test(value)) {
    return new Date(value.replace(' ', 'T') + '+07:00');
  }
  return new Date(value);
}

export function formatDate(value: DateValue): string {
  if (!value) return '—';
  if (typeof value === 'string' && isoDate.test(value)) {
    if (!validCalendarDay(value)) return '—';
    return value.slice(8) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4);
  }
  const date = timestamp(value);
  return Number.isNaN(date.getTime()) ? '—' : calendarDate.format(date);
}

export function formatDateValue(value: string): string {
  if (isoDate.test(value)) return formatDate(value);
  if (localStamp.test(value) || zonedStamp.test(value)) return formatDateTime(value);
  return value;
}

export function formatDateTime(value: DateValue): string {
  if (!value) return '—';
  if (typeof value === 'string' && isoDate.test(value)) return formatDate(value);
  const date = timestamp(value);
  return Number.isNaN(date.getTime()) ? '—' : calendarDate.format(date) + ' ' + clockTime.format(date);
}

export function parseDateInput(text: string, withTime = false): string {
  const [date, time, extra] = text.trim().split(/\s+/);
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(date);
  if (!parts || extra || (withTime ? !/^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? '') : !!time)) return '';
  const [, day, month, year] = parts;
  const iso = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
  if (!validCalendarDay(iso)) return '';
  return withTime ? iso + 'T' + time : iso;
}
