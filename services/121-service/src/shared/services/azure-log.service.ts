import { Injectable } from '@nestjs/common';
import type { Logger } from '@opentelemetry/api-logs';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';

import { IS_PRODUCTION } from '@121-service/src/config';
import { env } from '@121-service/src/env';

@Injectable()
export class AzureLogService {
  telemetryLogger?: Logger;

  public constructor() {
    if (env.APPLICATIONINSIGHTS_CONNECTION_STRING) {
      this.telemetryLogger = logs.getLogger('121-service');
    }
  }

  public logError(error: Error, alert: boolean): void {
    if (!this.telemetryLogger) {
      throw error;
    }

    console.log('Logging error to Azure - :', error);
    try {
      const exceptionMessage =
        error instanceof Error ? error.message : String(error);
      const exceptionAttributes =
        error instanceof Error
          ? {
              'exception.type': error.name,
              'exception.message': error.message,
              ...(error.stack ? { 'exception.stacktrace': error.stack } : {}),
            }
          : {
              'exception.type': typeof error,
              'exception.message': exceptionMessage,
            };

      this.telemetryLogger.emit({
        body: exceptionMessage,
        severityNumber: alert ? SeverityNumber.FATAL : SeverityNumber.ERROR,
        severityText: alert ? 'FATAL' : 'ERROR',
        attributes: exceptionAttributes,
      });
    } catch (trackExceptionError) {
      console.error('An error occurred in logError:', trackExceptionError);
    }
  }

  public traceAzure(message: string): void {
    if (!IS_PRODUCTION) {
      console.log(message);
    }
    if (!this.telemetryLogger) {
      return;
    }
    this.telemetryLogger.emit({ body: message });
  }

  public trackEvent({
    name,
    properties,
  }: {
    name: string;
    properties: Record<string, string>;
  }): void {
    if (!IS_PRODUCTION) {
      console.log(`Event: ${name}`, properties);
    }
    if (!this.telemetryLogger) {
      return;
    }

    try {
      this.telemetryLogger.emit({
        body: name,
        attributes: {
          ...properties,
          'microsoft.custom_event.name': name,
        },
      });
    } catch (trackEventError) {
      console.error('An error occurred in trackEvent:', trackEventError);
    }
  }
}
