import { useMicrosoftOpenTelemetry } from '@microsoft/opentelemetry';

import { env } from '@121-service/src/env';

const connectionString = env.APPLICATIONINSIGHTS_CONNECTION_STRING;

if (connectionString) {
  useMicrosoftOpenTelemetry({
    azureMonitor: {
      azureMonitorExporterOptions: {
        connectionString,
      },
    },
  });
}
