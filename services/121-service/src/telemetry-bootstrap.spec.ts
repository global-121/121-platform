const mockUseMicrosoftOpenTelemetry = jest.fn();
const mockRegisterInstrumentations = jest.fn();

jest.mock('@microsoft/opentelemetry', () => ({
  useMicrosoftOpenTelemetry: mockUseMicrosoftOpenTelemetry,
}));

jest.mock('@opentelemetry/instrumentation', () => ({
  ...jest.requireActual('@opentelemetry/instrumentation'),
  registerInstrumentations: mockRegisterInstrumentations,
}));

jest.mock('@opentelemetry/instrumentation-express', () => ({
  ...jest.requireActual('@opentelemetry/instrumentation-express'),
  ExpressInstrumentation: jest.fn(),
}));

describe('API telemetry startup', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('configures Azure Monitor and registers Express route tracking without layer spans', () => {
    // Arrange
    const connectionString = 'test-connection-string';
    jest.doMock('@121-service/src/env', () => ({
      env: { APPLICATIONINSIGHTS_CONNECTION_STRING: connectionString },
    }));
    const { ExpressInstrumentation } = jest.requireMock<
      typeof import('@opentelemetry/instrumentation-express')
    >('@opentelemetry/instrumentation-express');

    // Act
    jest.requireActual('@121-service/src/telemetry-bootstrap');

    // Assert
    expect(mockUseMicrosoftOpenTelemetry).toHaveBeenCalledTimes(1);
    expect(mockUseMicrosoftOpenTelemetry).toHaveBeenCalledWith(
      expect.objectContaining({
        instrumentationOptions: expect.objectContaining({
          http: { enabled: true },
        }),
        azureMonitor: expect.objectContaining({
          azureMonitorExporterOptions: { connectionString },
          enableLiveMetrics: false,
        }),
      }),
    );
    expect(ExpressInstrumentation).toHaveBeenCalledWith({
      ignoreLayersType: expect.arrayContaining([
        'router',
        'middleware',
        'request_handler',
      ]),
    });
    expect(mockRegisterInstrumentations).toHaveBeenCalledWith({
      instrumentations: [expect.any(ExpressInstrumentation)],
    });
  });

  it('leaves telemetry disabled when the connection string is absent', () => {
    // Arrange
    jest.doMock('@121-service/src/env', () => ({ env: {} }));

    // Act
    jest.requireActual('@121-service/src/telemetry-bootstrap');

    // Assert
    expect(mockUseMicrosoftOpenTelemetry).not.toHaveBeenCalled();
    expect(mockRegisterInstrumentations).not.toHaveBeenCalled();
  });
});
