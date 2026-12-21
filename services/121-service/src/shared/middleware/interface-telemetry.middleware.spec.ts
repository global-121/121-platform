import { trace } from '@opentelemetry/api';
import { NextFunction, Request, Response } from 'express';

import { interfaceTelemetryMiddleware } from '@121-service/src/shared/middleware/interface-telemetry.middleware';

jest.mock('@opentelemetry/api', () => ({
  trace: {
    getActiveSpan: jest.fn(),
  },
}));

describe('interface telemetry middleware', () => {
  const activeSpan = {
    spanContext: () => ({
      traceId: '00000000000000000000000000000000',
      spanId: '0000000000000000',
      traceFlags: 0,
    }),
    setAttribute: jest.fn(),
    setAttributes: jest.fn(),
    addEvent: jest.fn(),
    addLink: jest.fn(),
    addLinks: jest.fn(),
    setStatus: jest.fn(),
    updateName: jest.fn(),
    end: jest.fn(),
    isRecording: jest.fn().mockReturnValue(true),
    recordException: jest.fn(),
  };
  let request: Request;
  let next: NextFunction;

  beforeEach(() => {
    jest.clearAllMocks();
    request = {
      get: jest.fn(),
    } as unknown as Request;
    next = jest.fn();
  });

  it('adds the interface name to the active span and continues the request', () => {
    jest.mocked(trace.getActiveSpan).mockReturnValue(activeSpan);
    jest.mocked(request.get).mockReturnValue('portal');

    interfaceTelemetryMiddleware(request, {} as Response, next);

    expect(activeSpan.setAttribute).toHaveBeenCalledWith('interface', 'portal');
    expect(next).toHaveBeenCalled();
  });

  it('does not add an attribute when the interface header is absent', () => {
    jest.mocked(trace.getActiveSpan).mockReturnValue(activeSpan);
    jest.mocked(request.get).mockReturnValue(undefined);

    interfaceTelemetryMiddleware(request, {} as Response, next);

    expect(activeSpan.setAttribute).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('continues the request when there is no active span', () => {
    jest.mocked(trace.getActiveSpan).mockReturnValue(undefined);
    jest.mocked(request.get).mockReturnValue('portal');

    interfaceTelemetryMiddleware(request, {} as Response, next);

    expect(next).toHaveBeenCalled();
  });
});
