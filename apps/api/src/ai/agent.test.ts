import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';
import { receiptReaderFromEnv } from '../modules/expenses/expenses.module';
import { AgentReceiptReader } from '../modules/expenses/receipt-reader';
import { AgentTask } from './agent';
import { ClaudeAgentModel } from './claude-agent';
import { OpenAIAgentModel } from './openai-agent';

const lookup = vi.fn(async (q: { amount: number }) => [{ where: 'this report', amount: q.amount }]);
const task = (): AgentTask<{ total: number }> => ({
  system: 'Read the file.',
  file: { name: 'r.png', mediaType: 'image/png', data: Buffer.from('png') },
  prompt: 'Go.',
  tools: [{ name: 'lookup', description: 'Finds lines.', schema: z.object({ amount: z.number() }), run: lookup }],
  finish: { name: 'submit', description: 'Result.', schema: z.object({ total: z.number() }) },
  maxTurns: 5,
});

/** Scripted replies; records each request. */
function scripted<T>(replies: T[]) {
  const requests: any[] = [];
  const create = vi.fn(async (req: any) => {
    requests.push(structuredClone(req));
    return replies.shift()!;
  });
  return { create, requests };
}

afterEach(() => vi.clearAllMocks());

describe('ClaudeAgentModel', () => {
  const toolUse = (id: string, name: string, input: unknown) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });

  it('runs tools, returns tool errors to the model, and finishes on the submit tool', async () => {
    const api = scripted([toolUse('t1', 'lookup', { amount: 12 }), toolUse('t2', 'submit', { total: 'x' }), toolUse('t3', 'submit', { total: 12 })]);
    const model = new ClaudeAgentModel('claude-test', { beta: { messages: { create: api.create } } } as any);

    await expect(model.run(task())).resolves.toEqual({ total: 12 });

    expect(lookup).toHaveBeenCalledWith({ amount: 12 });
    expect(api.requests[0].tools.map((t: any) => [t.name, t.strict])).toEqual([['lookup', true], ['submit', true]]);
    expect(api.requests[0].tools[0].input_schema).toMatchObject({ type: 'object', additionalProperties: false, required: ['amount'] });
    expect(api.requests[0].messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/png' } });
    expect(api.requests[1].messages.at(-1).content[0]).toMatchObject({ tool_use_id: 't1', content: JSON.stringify([{ where: 'this report', amount: 12 }]), is_error: false });
    expect(api.requests[2].messages.at(-1).content[0]).toMatchObject({ tool_use_id: 't2', is_error: true });
  });

  it('asks once for the result, then gives up', async () => {
    const text = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] };
    const api = scripted([text, text]);
    const model = new ClaudeAgentModel('claude-test', { beta: { messages: { create: api.create } } } as any);
    await expect(model.run(task())).rejects.toMatchObject({ kind: 'unreadable' });
    expect(api.requests[1].messages.at(-1)).toEqual({ role: 'user', content: 'Call submit with your result.' });
  });

  it('treats a refusal as unreadable', async () => {
    const api = scripted([{ stop_reason: 'refusal', content: [] }]);
    const model = new ClaudeAgentModel('claude-test', { beta: { messages: { create: api.create } } } as any);
    await expect(model.run(task())).rejects.toMatchObject({ kind: 'unreadable' });
  });
});

describe('OpenAIAgentModel', () => {
  const call = (id: string, name: string, args: unknown) => ({ status: 'completed', output: [{ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) }] });

  it('runs tools without storing anything at OpenAI and finishes on the submit tool', async () => {
    const api = scripted([call('c1', 'lookup', { amount: 7 }), call('c2', 'submit', { total: 7 })]);
    const model = new OpenAIAgentModel('gpt-5.5', { responses: { create: api.create } } as any);

    await expect(model.run({ ...task(), file: { name: 'r.pdf', mediaType: 'application/pdf', data: Buffer.from('%PDF') } })).resolves.toEqual({ total: 7 });

    const first = api.requests[0];
    expect(first).toMatchObject({ model: 'gpt-5.5', store: false, include: ['reasoning.encrypted_content'], instructions: 'Read the file.' });
    expect(first.tools.map((t: any) => [t.type, t.name, t.strict])).toEqual([['function', 'lookup', true], ['function', 'submit', true]]);
    expect(first.input[0].content[0]).toMatchObject({ type: 'input_file', filename: 'r.pdf', file_data: expect.stringMatching(/^data:application\/pdf;base64,/) });
    expect(api.requests[1].input.at(-1)).toEqual({ type: 'function_call_output', call_id: 'c1', output: JSON.stringify([{ where: 'this report', amount: 7 }]) });
  });

  it('leaves out reasoning settings for non-reasoning models', async () => {
    const api = scripted([call('c1', 'submit', { total: 1 })]);
    await new OpenAIAgentModel('gpt-4.1', { responses: { create: api.create } } as any).run(task());
    expect(api.requests[0].reasoning).toBeUndefined();
    expect(api.requests[0].input[0].content[0]).toMatchObject({ type: 'input_image', image_url: expect.stringMatching(/^data:image\/png;base64,/) });
  });

  it('treats a refusal as unreadable', async () => {
    const api = scripted([{ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }] }]);
    await expect(new OpenAIAgentModel('gpt-5.5', { responses: { create: api.create } } as any).run(task())).rejects.toMatchObject({ kind: 'unreadable' });
  });
});

describe('receiptReaderFromEnv', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('is off unless a provider is named', () => {
    expect(receiptReaderFromEnv({}).available).toBe(false);
    expect(receiptReaderFromEnv({ RECEIPT_READER: 'gemini' }).available).toBe(false);
  });

  it('accepts openai or chatgpt with an OpenAI key, and is off without one', () => {
    delete process.env.OPENAI_API_KEY;
    expect(receiptReaderFromEnv({ RECEIPT_READER: 'openai' }).available).toBe(false);
    process.env.OPENAI_API_KEY = 'test-key';
    const reader = receiptReaderFromEnv({ RECEIPT_READER: 'ChatGPT' });
    expect(reader).toBeInstanceOf(AgentReceiptReader);
    expect((reader as AgentReceiptReader).provider).toBe('openai');
  });

  it('accepts claude', () => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    const reader = receiptReaderFromEnv({ RECEIPT_READER: 'claude' });
    expect((reader as AgentReceiptReader).provider).toBe('claude');
  });
});
