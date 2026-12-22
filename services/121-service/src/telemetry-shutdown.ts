import { shutdownMicrosoftOpenTelemetry } from '@microsoft/opentelemetry';

import { env } from '@121-service/src/env';
import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import { waitFor } from '@121-service/src/utils/waitFor.helper';

const TELEMETRY_SHUTDOWN_TIMEOUT_MS = 5_000;

export async function reportFatalError({
  error,
}: {
  error: Error;
}): Promise<void> {
  if (!env.APPLICATIONINSIGHTS_CONNECTION_STRING) {
    return;
  }

  const logService = new AzureLogService();
  logService.logError(error, true);
  logService.logError(new Error('Uncaught Exception: restarting'), true);

  await Promise.race([
    shutdownMicrosoftOpenTelemetry(),
    waitFor(TELEMETRY_SHUTDOWN_TIMEOUT_MS),
  ]);
}
