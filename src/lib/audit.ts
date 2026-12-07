export function describe(a: any): string {
  const d = a.details ?? {}; if (a.action === 'insert') return 'created'; if (a.action === 'archive') return 'archived'; if (a.action === 'void') return 'voided'; if (a.action === 'delete') return 'removed';
  const keys = Array.isArray(d.changed) ? d.changed : Object.keys(d);
  return keys.length ? `changed ${keys.slice(0, 4).join(', ')}` : 'updated';
}
