import { Injectable, Logger } from '@nestjs/common';
import type { Database } from '../tables';
import { setDevPersonas } from '../dev-personas';
import { exportSeedConfig, seedFromExports } from './export-seed';
import { seed } from './seed';

type Tables = { [K in keyof Database]: Database[K][] };

/** In-process stand-in for the Timetrax database. Data resets on restart. */
@Injectable()
export class MemoryDb {
  readonly tables: Tables;
  private readonly identities = new Map<string, number>();

  constructor() {
    // SEED_EXPORT_DIR: local table exports instead of the synthetic seed (never in tests or git).
    const exports = process.env.VITEST ? null : exportSeedConfig();
    if (exports) {
      const loaded = seedFromExports(new Date(), exports);
      this.tables = loaded.tables;
      setDevPersonas(loaded.personas);
      new Logger('MemoryDb').log(`Loaded ${loaded.tables.UserMaster.length} users and ${loaded.tables.ProjectMaster.length} projects from ${exports.dir}`);
    } else {
      this.tables = seed(new Date());
    }
    // Start each IDENTITY column after the highest seeded value.
    this.initIdentity('tsh_ID', this.tables.TimeSheetHeader.map((r) => r.tsh_ID));
    this.initIdentity('tsd_LineNo', this.tables.TimeSheetDetails.map((r) => r.tsd_LineNo));
    this.initIdentity('thd_ID', this.tables.TimesheetHrsDescription.map((r) => r.thd_ID));
    this.initIdentity('exh_ID', this.tables.ExpenseHeader.map((r) => r.exh_ID));
    this.initIdentity('ReceiptId', this.tables.ExpenseReceipts.map((r) => r.ReceiptId));
    this.initIdentity('ctg_id', this.tables.ExpenseCategories.map((r) => r.ctg_id));
    this.initIdentity('SR_ID', this.tables.StatusReport.map((r) => r.SR_ID));
    this.initIdentity('proj_id', this.tables.ProjectMaster.map((r) => r.proj_id));
    this.initIdentity('task_id', this.tables.ProjectTasks.map((r) => r.task_id));
    this.initIdentity('rta_RouteId', this.tables.RouteApproval.map((r) => r.rta_RouteId));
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
