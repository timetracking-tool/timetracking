import { Module } from '@nestjs/common';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { ClaudeReceiptReader, DisabledReceiptReader, ReceiptReader } from './receipt-reader';
import { ReceiptsController } from './receipts.controller';
import { ReceiptsService } from './receipts.service';

@Module({
  controllers: [ExpensesController, ReceiptsController],
  providers: [
    ExpensesService,
    ReceiptsService,
    {
      // Off by default: receipts go to an external service only when an admin opts in.
      provide: ReceiptReader,
      useFactory: () =>
        process.env.RECEIPT_READER === 'claude'
          ? new ClaudeReceiptReader(process.env.RECEIPT_READER_MODEL || 'claude-opus-5-5')
          : new DisabledReceiptReader(),
    },
  ],
  exports: [ExpensesService, ReceiptsService],
})
export class ExpensesModule {}
