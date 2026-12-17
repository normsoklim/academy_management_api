import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import { RequestContext } from '../interfaces/request-context.interface.js';
import {
  ApiErrorDetail,
  ApiErrorResponse,
} from '../interfaces/api-response.interface.js';

const GENERIC_SERVER_ERROR_MESSAGE = 'An unexpected error occurred.';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();

    const request = ctx.getRequest<RequestContext>();
    const response = ctx.getResponse();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = GENERIC_SERVER_ERROR_MESSAGE;
    let details: ApiErrorDetail[] | null = null;

    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as {
          message?: string | string[];
          details?: ApiErrorDetail[];
        };

        if (Array.isArray(body.message)) {
          message = 'Validation failed.';
          details = body.message.map((item) => ({
            field: '',
            messages: [item],
          }));
        } else if (typeof body.message === 'string') {
          message = body.message;
        }

        if (body.details) {
          details = body.details;
        }
      } else if (exception.message) {
        message = exception.message;
      }
    }

    // Never expose internal server details to the client. The real message
    // and stack are written to the server log only.
    const logMessage = message;
    if (statusCode >= 500) {
      message = GENERIC_SERVER_ERROR_MESSAGE;
      details = null;
    }

    const requestId = request.requestId ?? 'unknown';
    const stack = exception instanceof Error ? exception.stack : undefined;

    if (statusCode >= 500) {
      this.logger.error(
        `${request.method} ${request.originalUrl} - ${statusCode} - ${logMessage} - Request ID: ${requestId}`,
        stack,
      );
    } else {
      this.logger.warn(
        `${request.method} ${request.originalUrl} - ${statusCode} - ${logMessage} - Request ID: ${requestId}`,
      );
    }

    const responseBody: ApiErrorResponse = {
      success: false,
      statusCode,
      error: HttpStatus[statusCode] ?? 'ERROR',
      message,
      details,
      timestamp: new Date().toISOString(),
      path: request.originalUrl,
      requestId: request.requestId ?? null,
    };

    httpAdapter.reply(response, responseBody, statusCode);
  }
}
