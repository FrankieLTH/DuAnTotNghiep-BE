// The end date is the last full day of maintenance, in the property's timezone.
export function branchOpenForStay(alias: string, start: string, end: string): string {
  return `(${alias}.status = 'active' AND (
    ${alias}.closure_start IS NULL OR ${alias}.closure_start >= ${end}
    OR (${alias}.closure_end IS NOT NULL AND DATE_ADD(${alias}.closure_end, INTERVAL 1 DAY) <= ${start})
  ))`;
}

export function branchOperationColumns(alias: string): string {
  return `CASE WHEN ${alias}.status <> 'active' THEN 'temporarily_closed'
    WHEN ${alias}.closure_start IS NULL THEN 'active'
    WHEN ${alias}.closure_end IS NULL THEN 'temporarily_closed'
    ELSE 'maintenance' END AS operation,
    DATE_FORMAT(${alias}.closure_start, '%Y-%m-%d') AS closure_start,
    DATE_FORMAT(${alias}.closure_end, '%Y-%m-%d') AS closure_end`;
}
