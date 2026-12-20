import type { EntityManager } from 'typeorm';
import type { Policy } from '@shared/night-pricing';
export async function policy(db: EntityManager, lock = false): Promise<Policy> {
  const [row] = await db.query(
    'SELECT revision,config FROM nightly_policy WHERE id=1' + (lock ? ' FOR UPDATE' : ''),
  );
  return {
    ...(typeof row.config === 'string' ? JSON.parse(row.config) : row.config),
    revision: row.revision,
  };
}
