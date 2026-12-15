import type { ExpenseCategoryOption } from '@timetrax/shared';

/** Mantine Select groups: { group, items }; ungrouped categories go under "Other". */
export function categoryOptions(categories: ExpenseCategoryOption[]) {
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const c of categories) {
    const g = c.group ?? 'Other';
    groups.set(g, [...(groups.get(g) ?? []), { value: String(c.id), label: c.name }]);
  }
  return [...groups].map(([group, items]) => ({ group, items }));
}
