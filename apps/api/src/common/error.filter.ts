import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { apiError, type ApiErrorCode } from '@lifeos/shared';

const CODES: Record<number, ApiErrorCode> = {
  400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 429: 'rate_limited',
};

/** Every error leaves the API in one shape: { error: { code, message, details? } }. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const body = e.getResponse() as { code?: ApiErrorCode; message?: string | string[]; details?: unknown } | string;
      const msg = typeof body === 'string' ? body : Array.isArray(body.message) ? body.message.join('; ') : (body.message ?? e.message);
      const code = (typeof body === 'object' && body.code) || CODES[status] || 'internal';
      res.status(status).json(apiError(code, msg, typeof body === 'object' ? body.details : undefined));
      return;
    }
    this.log.error(e);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(apiError('internal', 'Something went wrong'));
  }
}
