import { trace } from '@opentelemetry/api';
import { NextFunction, Request, Response } from 'express';

import { INTERFACE_NAME_HEADER } from '@121-service/src/shared/enum/interface-names.enum';

export function interfaceTelemetryMiddleware(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  const interfaceName = request.get(INTERFACE_NAME_HEADER);
  if (interfaceName) {
    trace.getActiveSpan()?.setAttribute('interface', interfaceName);
  }
  next();
}
