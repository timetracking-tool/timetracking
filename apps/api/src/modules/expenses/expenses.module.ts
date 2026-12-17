import { Logger, Module } from '@nestjs/common';
import { AgentModel } from '../../ai/agent';
import { ClaudeAgentModel } from '../../ai/claude-agent';
import { OpenAIAgentModel } from '../../ai/openai-agent';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { AgentReceiptReader, DisabledReceiptReader, ReceiptReader } from './receipt-reader';
import { ReceiptsController } from './receipts.controller';
import { ReceiptsService } from './receipts.service';

const DEFAULT_MODEL: Record<string, string> = { claude: 'claude-opus-5-5', openai: 'gpt-5.5' };

/** RECEIPT_READER=claude|openai (or chatgpt) turns the reader on; RECEIPT_READER_MODEL overrides the model. */
export function receiptReaderFromEnv(env: NodeJS.ProcessEnv = process.env): ReceiptReader {
  const logger = new Logger('ReceiptReader');
  const name = env.RECEIPT_READER?.trim().toLowerCase();
  const provider = name === 'chatgpt' ? 'openai' : name;
  if (!provider) return new DisabledReceiptReader();
  if (!(provider in DEFAULT_MODEL)) {
    logger.warn(`RECEIPT_READER=${name} is not known (use claude or openai). Receipt reading is off.`);
    return new DisabledReceiptReader();
  }
  const model = env.RECEIPT_READER_MODEL?.trim() || DEFAULT_MODEL[provider]!;
  try {
    const agent: AgentModel = provider === 'openai' ? new OpenAIAgentModel(model) : new ClaudeAgentModel(model);
    logger.log(`Receipt reading on: ${provider}, ${model}.`);
    return new AgentReceiptReader(agent);
  } catch (e) {
    // The SDKs throw here when no API key is set.
    logger.warn(`Receipt reading is off: ${(e as Error).message}`);
    return new DisabledReceiptReader();
  }
}

@Module({
  controllers: [ExpensesController, ReceiptsController],
  providers: [
    ExpensesService,
    ReceiptsService,
    // Off by default: receipts go to an external service only when an admin opts in.
    { provide: ReceiptReader, useFactory: () => receiptReaderFromEnv() },
  ],
  exports: [ExpensesService, ReceiptsService],
})
export class ExpensesModule {}
