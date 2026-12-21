const mockUseMicrosoftOpenTelemetry = jest.fn();

jest.mock('@microsoft/opentelemetry', () => ({
  useMicrosoftOpenTelemetry: mockUseMicrosoftOpenTelemetry,
}));

describe('API telemetry startup', () => {
  beforeEach(() => {
    jest.resetModules();
    mockUseMicrosoftOpenTelemetry.mockClear();
  });

  it('configures Azure Monitor with the validated connection string', () => {
    // Arrange
    const connectionString = 'test-connection-string';
    jest.doMock('@121-service/src/env', () => ({
      env: { APPLICATIONINSIGHTS_CONNECTION_STRING: connectionString },
    }));

    // Act
    jest.requireActual('@121-service/src/telemetry-bootstrap');

    // Assert
    expect(mockUseMicrosoftOpenTelemetry).toHaveBeenCalledTimes(1);
    expect(mockUseMicrosoftOpenTelemetry).toHaveBeenCalledWith({
      azureMonitor: { azureMonitorExporterOptions: { connectionString } },
    });
  });

  it('leaves telemetry disabled when the connection string is absent', () => {
    // Arrange
    jest.doMock('@121-service/src/env', () => ({ env: {} }));

    // Act
    jest.requireActual('@121-service/src/telemetry-bootstrap');

    // Assert
    expect(mockUseMicrosoftOpenTelemetry).not.toHaveBeenCalled();
  });
});
