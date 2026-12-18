import { useEffect, useId, useRef, useState } from 'react';
import { formatDate } from '../../utils/dateDisplay';

export function SearchDateField({ label, value, min, align = 'left', note, locked, onChange }: {
  label: string;
  value: string;
  min: string;
  align?: 'left' | 'right';
  note?: string;
  locked?: boolean;
  onChange: (value: string) => void;
}) {
  const [month, setMonth] = useState('');
  const field = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const calendar = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!month) return;
    const closeOutside = (event: PointerEvent) => {
      if (!field.current?.contains(event.target as Node)) setMonth('');
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [month]);

  function close() {
    setMonth('');
    trigger.current?.focus();
  }

  function toggle() {
    if (month) { close(); return; }
    const initial = value && value >= min ? value : min;
    setMonth(initial.slice(0, 7));
  }

  useEffect(() => {
    if (month && !calendar.current?.contains(document.activeElement)) {
      calendar.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], button[data-day]:enabled')?.focus();
    }
  }, [month]);

  const [year, number] = (month || min.slice(0, 7)).split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const monthDate = (offset: number) => new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cell = (
    <>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#73665C] mb-0.5">
        {label} {note && <small className="normal-case text-[#C4572E]">{note}</small>}
      </span>
      <span className="block text-xs sm:text-sm font-semibold text-[#241C18]">{value ? formatDate(value) : 'Chọn ngày'}</span>
    </>
  );
  return (
    <div ref={field} className="relative min-w-0 lg:w-40 border-r border-[#EFE8DD]"
      onKeyDown={event => { if (event.key === 'Escape' && month) { event.stopPropagation(); close(); } }}>
      {locked ? <div className="px-4 py-2 text-left">{cell}</div> : (
        <button ref={trigger} type="button" aria-label={label + (value ? ' ' + formatDate(value) : '')}
          aria-expanded={!!month} aria-controls={month ? panelId : undefined} onClick={toggle}
          className="relative w-full rounded-xl px-4 py-2 pr-9 text-left hover:bg-[#FAF6F0] focus-visible:outline-[#C4572E]">
          {cell}
          <span aria-hidden="true" className="site-date-icon absolute right-3 top-1/2 -translate-y-1/2 text-[#765345]" />
        </button>
      )}
      {!!month && !locked && (
        <div ref={calendar} id={panelId} role="group" aria-label={'Lịch ' + label.toLowerCase()}
          className={`absolute top-full z-50 mt-1 w-[17rem] max-w-[calc(100vw_-_2rem)] rounded-xl border border-[#E8E2D8] bg-white p-3 text-[#241C18] shadow-xl ${align === 'left' ? 'left-0' : 'right-0'}`}>
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <button type="button" aria-label="Tháng trước" onClick={() => setMonth(monthDate(-1))}
              disabled={month <= min.slice(0, 7)} className="rounded px-2 py-1 hover:bg-[#FAF6F0] disabled:opacity-30">‹</button>
            <span aria-live="polite">Tháng {month.slice(5)}/{month.slice(0, 4)}</span>
            <button type="button" aria-label="Tháng sau" onClick={() => setMonth(monthDate(1))}
              className="rounded px-2 py-1 hover:bg-[#FAF6F0]">›</button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(day => <span className="pb-1 text-[#73665C]" key={day}>{day}</span>)}
            {Array.from({ length: offset }, (_, index) => <span key={'gap-' + index} />)}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1;
              const date = month + '-' + String(day).padStart(2, '0');
              return <button type="button" key={date} data-day aria-label={formatDate(date)} aria-pressed={date === value}
                disabled={date < min} onClick={() => { onChange(date); close(); }}
                className={`h-8 rounded font-medium disabled:opacity-30 ${date === value ? 'bg-[#C4572E] text-white' : 'hover:bg-[#F7EDE8]'}`}>{day}</button>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
