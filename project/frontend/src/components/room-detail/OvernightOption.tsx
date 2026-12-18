import { STAY_TYPE_FACTORS } from '@shared/stay-window';

export function OvernightOption({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const { checkIn, checkOut } = STAY_TYPE_FACTORS.overnight;
  return (
    <label className="inline-flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#73665C]">
      <input type="checkbox" className="accent-[#C4572E]" checked={checked} onChange={event => onChange(event.target.checked)} />
      <strong className="text-[#3E2C23]">Qua đêm</strong>
      <span>{checkIn} – {checkOut} hôm sau · 1 đêm</span>
    </label>
  );
}
