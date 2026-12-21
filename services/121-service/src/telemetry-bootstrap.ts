import { useMicrosoftOpenTelemetry } from '@microsoft/opentelemetry';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import {
  ExpressInstrumentation,
  ExpressLayerType,
} from '@opentelemetry/instrumentation-express';

import { env } from '@121-service/src/env';

const connectionString = env.APPLICATIONINSIGHTS_CONNECTION_STRING;

if (connectionString) {
  useMicrosoftOpenTelemetry({
    azureMonitor: {
      azureMonitorExporterOptions: {
        connectionString,
      },
      enableLiveMetrics: true,
    },
  });

  registerInstrumentations({
    instrumentations: [
      new ExpressInstrumentation({
        // Supply the matched route to the HTTP span without emitting Express layer spans.
        ignoreLayersType: Object.values(ExpressLayerType),
      }),
    ],
  });
}
