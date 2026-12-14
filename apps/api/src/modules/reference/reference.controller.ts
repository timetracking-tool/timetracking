import { Controller, Get } from '@nestjs/common';
import type { Currency, ExpenseCategoryOption } from '@timetrax/shared';
import { ReferenceRepository } from '../../db/repositories';

@Controller('reference')
export class ReferenceController {
  constructor(private readonly reference: ReferenceRepository) {}

  @Get('currencies')
  async currencies(): Promise<Currency[]> {
    const rows = await this.reference.findCurrencies();
    return rows.map((c) => ({
      code: c.curr_Code.trim(),
      description: c.curr_Description?.trim() ?? c.curr_Code.trim(),
      base: c.curr_BaseFlag?.trim() === 'Y',
    }));
  }

  @Get('expense-categories')
  async categories(): Promise<ExpenseCategoryOption[]> {
    const rows = await this.reference.findCategories();
    return rows
      .map((c) => ({
        id: c.ctg_id,
        name: c.ctg_name,
        group: c.ctg_group,
        defaultPaidBy: c.ctg_PaidBy?.trim() === 'S' ? ('self' as const) : ('company' as const),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
