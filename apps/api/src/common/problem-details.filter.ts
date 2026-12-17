import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

/** Turns every error into RFC 9457 problem details. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const extra = typeof body === 'object' ? (body as Record<string, unknown>) : {};
      const title = (extra.title as string) ?? (typeof body === 'string' ? body : exception.message);
      res
        .status(status)
        .type('application/problem+json')
        .json({ type: 'about:blank', status, title, errors: extra.errors, conflicts: extra.conflicts });
      return;
    }
    this.logger.error(exception);
    res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .type('application/problem+json')
      .json({ type: 'about:blank', status: 500, title: 'Something went wrong. Try again.' });
  }
}
