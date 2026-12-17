import { z } from 'zod/v4';

/** A file the model looks at (receipt image or PDF). */
export interface AgentFile {
  name: string;
  mediaType: 'application/pdf' | 'image/jpeg' | 'image/png';
  data: Buffer;
}

/** A function the model may call while working. Results go back to it as JSON. */
export interface AgentTool<I = any> {
  name: string;
  description: string;
  schema: z.ZodType<I>;
  run(input: I): Promise<unknown>;
}

/** One task: look at a file, call tools as needed, finish by calling `finish` with the result. */
export interface AgentTask<O> {
  system: string;
  file: AgentFile;
  prompt: string;
  tools: AgentTool[];
  finish: { name: string; description: string; schema: z.ZodType<O> };
  /** Model calls before giving up. */
  maxTurns: number;
}

export type AgentErrorKind = 'busy' | 'auth' | 'unreadable' | 'failed';

export class AgentError extends Error {
  constructor(
    readonly kind: AgentErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** A tool-using model behind one provider's API (Claude, OpenAI). */
export abstract class AgentModel {
  abstract readonly provider: string;
  abstract run<O>(task: AgentTask<O>): Promise<O>;
}

/** JSON Schema for a tool's input, in the strict form both providers accept. */
export function toolSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}

export type ToolOutcome = { kind: 'result'; content: string; isError: boolean } | { kind: 'finished'; value: unknown };

/** Runs one tool call from the model. Bad input or a failing tool goes back to the model as an error. */
export async function callTool<O>(task: AgentTask<O>, name: string, rawInput: unknown): Promise<ToolOutcome> {
  const input = typeof rawInput === 'string' ? safeJson(rawInput) : rawInput;
  if (name === task.finish.name) {
    const parsed = task.finish.schema.safeParse(input);
    if (parsed.success) return { kind: 'finished', value: parsed.data };
    return { kind: 'result', content: `Invalid result: ${z.prettifyError(parsed.error)}`, isError: true };
  }
  const tool = task.tools.find((t) => t.name === name);
  if (!tool) return { kind: 'result', content: `Unknown tool ${name}.`, isError: true };
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) return { kind: 'result', content: `Invalid input: ${z.prettifyError(parsed.error)}`, isError: true };
  try {
    return { kind: 'result', content: JSON.stringify(await tool.run(parsed.data)), isError: false };
  } catch {
    return { kind: 'result', content: 'The tool failed. Continue without it.', isError: true };
  }
}

/** Provider error text for logs, with anything that looks like an API key hidden. */
export const masked = (message: string) => message.replace(/\b(sk-[\w-]*|sk_[\w-]*)[\w*.-]*/g, 'sk-…');

export const nudge = (task: AgentTask<unknown>) => `Call ${task.finish.name} with your result.`;

const safeJson = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
};
