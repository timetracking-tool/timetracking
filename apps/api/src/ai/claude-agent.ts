import Anthropic from '@anthropic-ai/sdk';
import { Logger } from '@nestjs/common';
import { AgentError, AgentModel, AgentTask, callTool, masked, nudge, toolSchema } from './agent';

/** Tool loop on Anthropic's Messages API. Credentials: ANTHROPIC_API_KEY or `ant auth login`. */
export class ClaudeAgentModel extends AgentModel {
  readonly provider = 'claude';
  private readonly logger = new Logger(ClaudeAgentModel.name);

  constructor(
    private readonly model: string,
    private readonly client: Pick<Anthropic, 'beta'> = new Anthropic(),
  ) {
    super();
  }

  async run<O>(task: AgentTask<O>): Promise<O> {
    const tools: Anthropic.Beta.BetaToolUnion[] = [...task.tools, task.finish].map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: toolSchema(t.schema) as Anthropic.Beta.BetaTool.InputSchema,
      strict: true,
    }));
    const data = task.file.data.toString('base64');
    const file: Anthropic.Beta.BetaContentBlockParam =
      task.file.mediaType === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
        : { type: 'image', source: { type: 'base64', media_type: task.file.mediaType, data } };
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: [file, { type: 'text', text: task.prompt }] }];

    let nudged = false;
    for (let turn = 0; turn < task.maxTurns; turn++) {
      const message = await this.call(() =>
        this.client.beta.messages.create({
          model: this.model,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'medium' },
          system: task.system,
          tools,
          messages,
        }),
      );
      if (message.stop_reason === 'refusal') {
        this.logger.warn(`Declined (${message.stop_details?.category ?? 'no category'})`);
        throw new AgentError('unreadable', 'This file could not be read.');
      }
      if (message.stop_reason === 'max_tokens') throw new AgentError('unreadable', 'This file could not be read.');
      messages.push({ role: 'assistant', content: message.content });

      const uses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (!uses.length) {
        if (nudged) break;
        nudged = true;
        messages.push({ role: 'user', content: nudge(task) });
        continue;
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const use of uses) {
        const outcome = await callTool(task, use.name, use.input);
        if (outcome.kind === 'finished') return outcome.value as O;
        results.push({ type: 'tool_result', tool_use_id: use.id, content: outcome.content, is_error: outcome.isError });
      }
      messages.push({ role: 'user', content: results });
    }
    throw new AgentError('unreadable', 'This file could not be read.');
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw new AgentError('busy', 'The receipt reader is busy. Try again shortly.');
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        this.logger.error(`Anthropic credentials were rejected: ${masked(e.message)}`);
        throw new AgentError('auth', 'The receipt reader is not configured correctly. Contact your admin.');
      }
      if (e instanceof Anthropic.APIError) this.logger.error(`Anthropic request failed: ${masked(e.message)}`);
      else this.logger.error(e);
      throw new AgentError('failed', 'This file could not be read. Try again.');
    }
  }
}
