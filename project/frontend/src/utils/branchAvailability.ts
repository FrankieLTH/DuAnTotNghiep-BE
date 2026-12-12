interface BranchDates {
  status?: string;
  operation?: 'active' | 'maintenance' | 'temporarily_closed';
  closure_start?: string | null;
  closure_end?: string | null;
}

export const branchDateLabel = (date: string) => date.split('-').reverse().join('/');

export function branchNotice(branch: BranchDates, checkIn: string, checkOut: string): string | null {
  if (branch.status && branch.status !== 'active') return 'Tạm đóng cửa';
  const start = branch.closure_start;
  const end = branch.closure_end;
  if (!start || !checkIn || !checkOut || checkOut < start || (end && checkIn > end)) return null;
  if (!end) return `Tạm đóng cửa từ ${branchDateLabel(start)}`;
  return `Bảo trì từ ${branchDateLabel(start)} đến hết ${branchDateLabel(end)}`;
}
