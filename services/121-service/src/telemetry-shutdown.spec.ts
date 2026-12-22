import { shutdownMicrosoftOpenTelemetry } from '@microsoft/opentelemetry';

import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import { reportFatalError } from '@121-service/src/telemetry-shutdown';
import { waitFor } from '@121-service/src/utils/waitFor.helper';

jest.mock('@microsoft/opentelemetry', () => ({
  shutdownMicrosoftOpenTelemetry: jest.fn(),
}));
jest.mock('@121-service/src/env', () => ({ env: {} }));
jest.mock('@121-service/src/utils/waitFor.helper');

describe('Fatal error reporting', () => {
  const { env } = jest.requireMock<{
    env: { APPLICATIONINSIGHTS_CONNECTION_STRING?: string };
  }>('@121-service/src/env');

  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
    delete env.APPLICATIONINSIGHTS_CONNECTION_STRING;
  });

  it('allows exit without rethrowing or shutting down when telemetry is disabled', async () => {
    // Arrange
    const error = new Error('Uncaught error');

    // Act
    await reportFatalError({ error });

    // Assert
    expect(shutdownMicrosoftOpenTelemetry).not.toHaveBeenCalled();
  });

  it('reports the original error and restart before shutting down', async () => {
    // Arrange
    env.APPLICATIONINSIGHTS_CONNECTION_STRING = 'test-connection-string';
    const error = new Error('Uncaught error');
    const logError = jest
      .spyOn(AzureLogService.prototype, 'logError')
      .mockImplementation();
    jest.mocked(shutdownMicrosoftOpenTelemetry).mockResolvedValue(undefined);
    jest.mocked(waitFor).mockReturnValue(Promise.withResolvers<void>().promise);

    // Act
    await reportFatalError({ error });

    // Assert
    expect(logError).toHaveBeenNthCalledWith(1, error, true);
    expect(logError).toHaveBeenNthCalledWith(
      2,
      new Error('Uncaught Exception: restarting'),
      true,
    );
    expect(shutdownMicrosoftOpenTelemetry).toHaveBeenCalledTimes(1);
  });

  it('allows exit after five seconds even if shutdown never completes', async () => {
    // Arrange
    env.APPLICATIONINSIGHTS_CONNECTION_STRING = 'test-connection-string';
    jest.spyOn(AzureLogService.prototype, 'logError').mockImplementation();
    jest
      .mocked(shutdownMicrosoftOpenTelemetry)
      .mockReturnValue(Promise.withResolvers<void>().promise);
    jest.mocked(waitFor).mockResolvedValue(undefined);

    // Act
    await reportFatalError({ error: new Error('Uncaught error') });

    // Assert
    expect(waitFor).toHaveBeenCalledWith(5_000);
  });
});
