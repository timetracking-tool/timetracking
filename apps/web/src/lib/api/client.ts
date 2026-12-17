import type { SaveConflict } from '@timetrax/shared';
import type { ZodType } from 'zod';
import { notifyUnauthorized } from '../auth-events';

export type ApiErrorKind = 'validation' | 'conflict' | 'forbidden' | 'notFound' | 'unauthorized' | 'offline' | 'server';

/** RFC 9457 problem details from the API, as a typed error. */
export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number,
    message: string,
    readonly fieldErrors: { path: string; message: string }[] = [],
    /** 409 from a timesheet save: which projects conflict and why. */
    readonly conflicts: SaveConflict[] = [],
  ) {
    super(message);
  }
}

const kindOf = (status: number): ApiErrorKind =>
  status === 400 ? 'validation'
  : status === 401 ? 'unauthorized'
  : status === 403 ? 'forbidden'
  : status === 404 ? 'notFound'
  : status === 409 ? 'conflict'
  : 'server';

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON, or FormData for file uploads. */
  body?: unknown;
  /** In development, responses are checked against the shared schema to catch drift early. */
  schema?: ZodType<T>;
}

async function send(path: string, method: string, body: unknown, accept: string): Promise<Response> {
  // The API refuses writes without this header (CSRF check for the session cookie).
  const headers: Record<string, string> = { accept, 'x-requested-with': 'timetrax' };
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['content-type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) });
  } catch {
    throw new ApiError('offline', 0, "You're offline or the server can't be reached. Try again.");
  }

  if (res.status === 401) notifyUnauthorized();
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as {
      title?: string;
      errors?: { path: string; message: string }[];
      conflicts?: SaveConflict[];
    };
    throw new ApiError(kindOf(res.status), res.status, problem.title ?? 'Something went wrong. Try again.', problem.errors ?? [], problem.conflicts ?? []);
  }
  return res;
}

/** A file from the API, as a blob. */
export async function apiBlob(path: string): Promise<Blob> {
  return (await send(path, 'GET', undefined, '*/*')).blob();
}

export async function api<T>(path: string, { method = 'GET', body, schema }: RequestOptions<T> = {}): Promise<T> {
  const res = await send(path, method, body, 'application/json');
  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  if (import.meta.env.DEV && schema) {
    const parsed = schema.safeParse(data);
    if (!parsed.success) console.warn(`API response for ${path} doesn't match the shared schema`, parsed.error.issues);
  }
  return data;
}

/** Message for one form field from a 400 problem response. */
export const fieldError = (error: unknown, path: string): string | undefined =>
  error instanceof ApiError ? error.fieldErrors.find((f) => f.path === path)?.message : undefined;

/** The top-level message to show for a failed request. */
export const errorText = (error: unknown): string => (error instanceof ApiError ? error.message : 'Something went wrong. Try again.');
