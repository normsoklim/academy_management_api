import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, Observable } from 'rxjs';

import { ApiSuccessResponse } from '../interfaces/api-response.interface.js';
import { RequestContext } from '../interfaces/request-context.interface.js';
import { RESPONSE_MESSAGE_KEY } from '../decorators/response-message.decorator.js';
import { SKIP_RESPONSE_TRANSFORM_KEY } from '../decorators/skip-response-transform.decorator.js';

@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, ApiSuccessResponse<T>>
{
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    const httpContext = context.switchToHttp();
    const request = httpContext.getRequest<RequestContext>();
    const response = httpContext.getResponse<Response>();

    const skipTransform = this.reflector.getAllAndOverride<boolean>(
      SKIP_RESPONSE_TRANSFORM_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (skipTransform) {
      return next.handle();
    }

    // 204 No Content responses must not carry a body, so leave them untouched.
    if (response.statusCode === HttpStatus.NO_CONTENT) {
      return next.handle();
    }

    const customMessage =
      this.reflector.getAllAndOverride<string>(
        RESPONSE_MESSAGE_KEY,
        [
          context.getHandler(),
          context.getClass(),
        ],
      );

    return next.handle().pipe(
      map((result) => {
        // 204 status can also be set by an interceptor or resolved later.
        if (response.statusCode === HttpStatus.NO_CONTENT) {
          return undefined;
        }

        let data = result;
        let meta: Record<string, unknown> | null = null;

        // Convert the existing pagination format:
        // { data: [...], pagination: {...} }
        // into the standard response envelope.
        if (
          result !== null &&
          typeof result === 'object' &&
          !Array.isArray(result) &&
          'data' in result &&
          'pagination' in result
        ) {
          data = result.data;
          meta = {
            pagination: result.pagination,
          };
        }

        const statusCode = response.statusCode;

        const defaultMessage =
          statusCode === 201
            ? 'Resource created successfully.'
            : 'Request successful.';

        return {
          success: true,
          statusCode,
          message: customMessage ?? defaultMessage,
          data: data ?? null,
          meta,
          timestamp: new Date().toISOString(),
          path: request.originalUrl,
          requestId: request.requestId ?? null,
        };
      }),
    );
  }
}
