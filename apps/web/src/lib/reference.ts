import { useQuery } from '@tanstack/react-query';
import type { Currency, ExpenseCategoryOption } from '@timetrax/shared';
import { api } from './api/client';
import { keys } from './api/keys';

/** Reference data changes rarely: cache for an hour (frontend-design §7.4). */
export const useCurrencies = () =>
  useQuery({ queryKey: keys.currencies, queryFn: () => api<Currency[]>('/reference/currencies'), staleTime: 3_600_000 });

export const useExpenseCategories = () =>
  useQuery({ queryKey: keys.categories, queryFn: () => api<ExpenseCategoryOption[]>('/reference/expense-categories'), staleTime: 3_600_000 });
