import { Logger } from '@nestjs/common';
import OpenAI from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { AgentError, AgentModel, AgentTask, callTool, masked, nudge, toolSchema } from './agent';

/** Reasoning models take a reasoning effort; older chat models reject it. */
const isReasoningModel = (model: string) => /^(o\d|gpt-5|gpt-6)/.test(model);

/** Tool loop on OpenAI's Responses API. Credentials: OPENAI_API_KEY. Nothing is stored at OpenAI (store: false). */
export class OpenAIAgentModel extends AgentModel {
  readonly provider = 'openai';
  private readonly logger = new Logger(OpenAIAgentModel.name);

  constructor(
    private readonly model: string,
    private readonly client: Pick<OpenAI, 'responses'> = new OpenAI(),
  ) {
    super();
  }

  async run<O>(task: AgentTask<O>): Promise<O> {
    const tools: OpenAI.Responses.FunctionTool[] = [...task.tools, task.finish].map((t) => ({
      type: 'function',
      name: t.name,
      description: t.description,
      parameters: toolSchema(t.schema),
      strict: true,
    }));
    const dataUrl = `data:${task.file.mediaType};base64,${task.file.data.toString('base64')}`;
    const file: OpenAI.Responses.ResponseInputContent =
      task.file.mediaType === 'application/pdf'
        ? { type: 'input_file', filename: task.file.name, file_data: dataUrl }
        : { type: 'input_image', image_url: dataUrl, detail: 'high' };
    const input: ResponseInputItem[] = [{ role: 'user', content: [file, { type: 'input_text', text: task.prompt }] }];
    const reasoning = isReasoningModel(this.model);

    let nudged = false;
    for (let turn = 0; turn < task.maxTurns; turn++) {
      const response = await this.call(() =>
        this.client.responses.create({
          model: this.model,
          instructions: task.system,
          input,
          tools,
          store: false,
          ...(reasoning ? { reasoning: { effort: 'medium' }, include: ['reasoning.encrypted_content'] } : {}),
        }),
      );
      const refused = response.output.some((o) => o.type === 'message' && o.content.some((c) => c.type === 'refusal'));
      if (refused) {
        this.logger.warn('Declined by the model.');
        throw new AgentError('unreadable', 'This file could not be read.');
      }
      if (response.status === 'incomplete') throw new AgentError('unreadable', 'This file could not be read.');
      input.push(...(response.output as ResponseInputItem[]));

      const calls = response.output.filter((o): o is OpenAI.Responses.ResponseFunctionToolCall => o.type === 'function_call');
      if (!calls.length) {
        if (nudged) break;
        nudged = true;
        input.push({ role: 'user', content: nudge(task) });
        continue;
      }
      for (const call of calls) {
        const outcome = await callTool(task, call.name, call.arguments);
        if (outcome.kind === 'finished') return outcome.value as O;
        input.push({ type: 'function_call_output', call_id: call.call_id, output: outcome.content });
      }
    }
    throw new AgentError('unreadable', 'This file could not be read.');
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof OpenAI.RateLimitError) throw new AgentError('busy', 'The receipt reader is busy. Try again shortly.');
      if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError) {
        this.logger.error(`OpenAI credentials were rejected: ${masked(e.message)}`);
        throw new AgentError('auth', 'The receipt reader is not configured correctly. Contact your admin.');
      }
      if (e instanceof OpenAI.APIError) this.logger.error(`OpenAI request failed: ${masked(e.message)}`);
      else this.logger.error(e);
      throw new AgentError('failed', 'This file could not be read. Try again.');
    }
  }
}
