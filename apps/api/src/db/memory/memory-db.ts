import { Injectable } from '@nestjs/common';
import type { Database } from '../tables';
import { seed } from './seed';

type Tables = { [K in keyof Database]: Database[K][] };

/** In-process stand-in for the Timetrax database. Data resets on restart. */
@Injectable()
export class MemoryDb {
  readonly tables: Tables;
  private readonly identities = new Map<string, number>();

  constructor() {
    this.tables = seed(new Date());
    // Start each IDENTITY column after the highest seeded value.
    this.initIdentity('tsh_ID', this.tables.TimeSheetHeader.map((r) => r.tsh_ID));
    this.initIdentity('tsd_LineNo', this.tables.TimeSheetDetails.map((r) => r.tsd_LineNo));
    this.initIdentity('thd_ID', this.tables.TimesheetHrsDescription.map((r) => r.thd_ID));
    this.initIdentity('exh_ID', this.tables.ExpenseHeader.map((r) => r.exh_ID));
    this.initIdentity('ctg_id', this.tables.ExpenseCategories.map((r) => r.ctg_id));
    this.initIdentity('SR_ID', this.tables.StatusReport.map((r) => r.SR_ID));
  }

  nextId(column: string): number {
    const next = (this.identities.get(column) ?? 0) + 1;
    this.identities.set(column, next);
    return next;
  }

  private initIdentity(column: string, values: number[]) {
    this.identities.set(column, values.length ? Math.max(...values) : 0);
  }
}
