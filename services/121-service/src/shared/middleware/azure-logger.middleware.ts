import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Logger } from '@opentelemetry/api-logs';
import { logs } from '@opentelemetry/api-logs';
import { NextFunction, Request, Response } from 'express';

import { env } from '@121-service/src/env';

@Injectable()
export class AzureLoggerMiddleware implements NestMiddleware {
  telemetryLogger?: Logger;

  constructor() {
    if (env.APPLICATIONINSIGHTS_CONNECTION_STRING) {
      this.telemetryLogger = logs.getLogger('121-service');
    }
  }

  use(request: Request, response: Response, next: NextFunction): void {
    if (this.telemetryLogger) {
      const ip = request.headers['x-forwarded-for'];
      const body = request.body;
      const { method, path: url } = request;

      response.on('close', () => {
        const { statusCode, statusMessage } = response;
        const requestLog = `Request: ${method} ${url} from: ${ip}. Request body: ${JSON.stringify(
          body,
        )}`;
        const responseLog = `Response: ${statusCode} ${statusMessage}`;
        this.telemetryLogger?.emit({
          body: `${requestLog} - ${responseLog}}`,
        });
      });
    }

    next();
  }
}
