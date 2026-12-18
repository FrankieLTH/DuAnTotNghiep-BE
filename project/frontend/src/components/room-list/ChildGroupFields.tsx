import type { ChildGroups } from '@shared/guest-booking';

export function ChildGroupFields({ groups, total, onChange }: {
  groups: ChildGroups;
  total: number;
  onChange: (groups: ChildGroups) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {([
        ['children0To6', 'Trẻ từ 0–6 tuổi'],
        ['children7To12', 'Trẻ từ 7–12 tuổi'],
      ] as const).map(([key, label]) => (
        <label key={key} className="block rounded-lg border border-[#E8E2D8] bg-white p-2 text-xs text-[#73665C]">
          {label}
          <input
            type="number" inputMode="numeric" min={0} max={total} step={1}
            value={groups[key]}
            onChange={event => onChange({ ...groups, [key]: Number(event.target.value) })}
            className="mt-1 w-full rounded border border-[#D0C8BC] px-2 py-1 text-center font-bold text-[#241C18]"
          />
        </label>
      ))}
    </div>
  );
}
