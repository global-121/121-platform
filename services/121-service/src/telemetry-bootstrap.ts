import { useMicrosoftOpenTelemetry } from '@microsoft/opentelemetry';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import {
  ExpressInstrumentation,
  ExpressLayerType,
} from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';

import { env } from '@121-service/src/env';

const connectionString = env.APPLICATIONINSIGHTS_CONNECTION_STRING;

if (connectionString) {
  useMicrosoftOpenTelemetry({
    samplingRatio: 1, // Use 100% of the traces available.
    tracesPerSecond: 0, // Use `samplingRatio` instead of fixed traces per second.
    instrumentationOptions: {
      http: { enabled: true },
      postgreSql: { enabled: true },
      redis: { enabled: true },
    },
    azureMonitor: {
      azureMonitorExporterOptions: {
        connectionString,
      },
      enableLiveMetrics: false,
      enablePerformanceCounters: true,
      enableStandardMetrics: true,
      enableTraceBasedSamplingForLogs: true, // Use above set sampling ratio for logs as well.
    },
  });

  registerInstrumentations({
    instrumentations: [
      new HttpInstrumentation(),
      new ExpressInstrumentation({
        // Supply the matched route to the HTTP span without emitting Express layer spans.
        ignoreLayersType: Object.values(ExpressLayerType),
      }),
    ],
  });
}
