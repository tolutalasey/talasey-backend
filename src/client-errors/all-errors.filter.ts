import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ClientErrorsService } from './client-errors.service.js';
import { requestIdOf } from './request-id.js';

export const SOMETHING_WENT_WRONG =
  "Something went wrong on our side. We've been told and we're on it. Please try again in a moment.";

interface Answer {
  statusCode: number;
  message: string | string[];
  [extra: string]: unknown;
}

const BODY_PROBLEMS: Record<string, Answer> = {
  'entity.too.large': {
    statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
    message: 'That is too large to send.',
  },
  'entity.parse.failed': {
    statusCode: HttpStatus.BAD_REQUEST,
    message: 'The request could not be read.',
  },
  'encoding.unsupported': {
    statusCode: HttpStatus.BAD_REQUEST,
    message: 'The request could not be read.',
  },
  'charset.unsupported': {
    statusCode: HttpStatus.BAD_REQUEST,
    message: 'The request could not be read.',
  },
};

// Every failure leaves the API in one shape with the request's ID. Our own failures are
// logged in full and the browser only ever hears that something went wrong.
@Catch()
export class AllErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllErrorsFilter.name);

  constructor(private readonly errors: ClientErrorsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = requestIdOf(request);
    const answer = answerFor(exception);
    if (answer.statusCode >= 500 && !switchedOff(exception))
      this.log(exception, request, requestId);
    if (response.headersSent) return;
    response.status(answer.statusCode).json({ ...answer, requestId });
  }

  private log(exception: unknown, request: Request, requestId: string | null) {
    const name = exception instanceof Error ? exception.name : 'Error';
    const message = exception instanceof Error ? exception.message : String(exception);
    this.logger.error(
      `${request.method} ${request.path} failed (${requestId}): ${name}: ${message}`,
    );
    void this.errors.record({
      area: 'server',
      page: `${request.method} ${request.path}`,
      message: `${name}: ${message}`,
      detail:
        exception instanceof Error ? exception.stack?.split('\n').slice(0, 12).join('\n') : null,
      requestId,
      userAgent: request.headers['user-agent'] ?? null,
    });
  }
}

// A part we turned off on purpose, such as the assistant, says so plainly and isn't logged.
const switchedOff = (exception: unknown) =>
  exception instanceof HttpException && exception.getStatus() === HttpStatus.SERVICE_UNAVAILABLE;

function answerFor(exception: unknown): Answer {
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    if (statusCode >= 500 && !switchedOff(exception))
      return { statusCode, message: SOMETHING_WENT_WRONG };
    const body = exception.getResponse();
    return typeof body === 'string'
      ? { statusCode, message: body }
      : { statusCode, ...(body as object), message: (body as Answer).message ?? exception.message };
  }
  const type = (exception as { type?: unknown } | null)?.type;
  const known = typeof type === 'string' ? BODY_PROBLEMS[type] : undefined;
  return known ?? { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: SOMETHING_WENT_WRONG };
}
