// Application dates belong to a specific recorded partnership, not its broker.
export function resolveApplicationDateRelationship<T extends { id: number }>(
  relationships: readonly T[],
  selectedId: number | null
): T | undefined {
  if (selectedId !== null) return relationships.find((r) => r.id === selectedId);
  return relationships.length === 1 ? relationships[0] : undefined;
}

export function isValidApplicationDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Only the submitted date changes on conflict; all other administrative metadata survives.
export const UPSERT_APPLICATION_DATE_SQL = `INSERT INTO broker_partnership_automation_ext
  (partnership_id, submission_date, partnership_approval_status, updated_at)
  VALUES (?, ?, ?, datetime('now'))
  ON CONFLICT(partnership_id) DO UPDATE SET
    submission_date = excluded.submission_date, updated_at = datetime('now')`;
