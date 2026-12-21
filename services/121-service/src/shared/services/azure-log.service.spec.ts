import type { Logger } from '@opentelemetry/api-logs';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';

import { env } from '@121-service/src/env';
import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';

jest.mock('@121-service/src/env', () => ({
  env: { APPLICATIONINSIGHTS_CONNECTION_STRING: 'test-connection-string' },
}));

const mockEnv = env as { APPLICATIONINSIGHTS_CONNECTION_STRING?: string };

describe('AzureLogService', () => {
  let service: AzureLogService;
  let mockEmit: jest.Mock;
  let consoleLogSpy: jest.SpyInstance;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    mockEmit = jest.fn();
    const mockTelemetryLogger: Logger = {
      emit: mockEmit,
      enabled: jest.fn().mockReturnValue(true),
    };
    jest.spyOn(logs, 'getLogger').mockReturnValue(mockTelemetryLogger);
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {
      // Suppress console output in tests
    });
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {
      // Suppress console output in tests
    });
    mockEnv.APPLICATIONINSIGHTS_CONNECTION_STRING = 'test-connection-string';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('when telemetry is configured', () => {
    beforeEach(() => {
      service = new AzureLogService();
    });

    describe('logging an error', () => {
      it('should emit an ERROR exception record when no alert is required', () => {
        // Arrange
        const error = new Error('Test error message');

        // Act
        service.logError(error, false);

        // Assert
        expect(consoleLogSpy).toHaveBeenCalledWith(
          'Logging error to Azure - :',
          error,
        );
        expect(mockEmit).toHaveBeenCalledWith({
          body: 'Test error message',
          severityNumber: SeverityNumber.ERROR,
          severityText: 'ERROR',
          attributes: {
            'exception.type': 'Error',
            'exception.message': 'Test error message',
            'exception.stacktrace': error.stack,
          },
        });
      });

      it('should emit a FATAL exception record of the specific error type when an alert is required', () => {
        // Arrange
        const error = new TypeError('Type error message');

        // Act
        service.logError(error, true);

        // Assert
        expect(mockEmit).toHaveBeenCalledWith({
          body: 'Type error message',
          severityNumber: SeverityNumber.FATAL,
          severityText: 'FATAL',
          attributes: {
            'exception.type': 'TypeError',
            'exception.message': 'Type error message',
            'exception.stacktrace': error.stack,
          },
        });
      });

      it('should omit the stack trace when the error has none', () => {
        // Arrange
        const error = new Error('Error without stack');
        delete error.stack;

        // Act
        service.logError(error, false);

        // Assert
        expect(mockEmit).toHaveBeenCalledWith(
          expect.objectContaining({
            attributes: {
              'exception.type': 'Error',
              'exception.message': 'Error without stack',
            },
          }),
        );
      });

      it('should describe a non-Error value by its type and string representation', () => {
        // Arrange
        const nonError = null as unknown as Error;

        // Act
        service.logError(nonError, false);

        // Assert
        expect(mockEmit).toHaveBeenCalledWith(
          expect.objectContaining({
            body: 'null',
            attributes: {
              'exception.type': 'object',
              'exception.message': 'null',
            },
          }),
        );
      });

      it('should not throw when emitting the exception record fails', () => {
        // Arrange
        const emitError = new Error('Emit failed');
        mockEmit.mockImplementation(() => {
          throw emitError;
        });

        // Act & Assert
        expect(() =>
          service.logError(new Error('Test error message'), false),
        ).not.toThrow();
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'An error occurred in logError:',
          emitError,
        );
      });
    });

    describe('tracing a message', () => {
      it.each([
        ['a regular message', 'Test log message'],
        ['an empty message', ''],
        ['a long message', 'A'.repeat(1000)],
        ['a message with special characters', 'Special: !@#$%^&*()'],
      ])('should emit %s as the record body', (_description, message) => {
        // Act
        service.traceAzure(message);

        // Assert
        expect(mockEmit).toHaveBeenCalledWith({ body: message });
      });
    });

    describe('tracking an event', () => {
      const testEvent = {
        name: 'TestEvent',
        properties: { userId: '1' },
      };

      it('should emit a custom event record with the event properties', () => {
        // Act
        service.trackEvent(testEvent);

        // Assert
        expect(mockEmit).toHaveBeenCalledWith({
          body: 'TestEvent',
          attributes: {
            userId: '1',
            'microsoft.custom_event.name': 'TestEvent',
          },
        });
      });

      it('should not throw when emitting the event record fails', () => {
        // Arrange
        const emitError = new Error('Azure unavailable');
        mockEmit.mockImplementation(() => {
          throw emitError;
        });

        // Act & Assert
        expect(() => service.trackEvent(testEvent)).not.toThrow();
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'An error occurred in trackEvent:',
          emitError,
        );
      });
    });
  });

  describe('when telemetry is not configured', () => {
    beforeEach(() => {
      mockEnv.APPLICATIONINSIGHTS_CONNECTION_STRING = undefined;
      service = new AzureLogService();
    });

    it.each([
      ['no alert', false],
      ['an alert', true],
    ])(
      'should rethrow the original error when logging an error with %s',
      (_description, alert) => {
        // Arrange
        const error = new Error('Test error message');

        // Act & Assert
        expect(() => service.logError(error, alert)).toThrow(error);
      },
    );

    it('should not emit a record when tracing a message', () => {
      // Act
      service.traceAzure('Test log message');

      // Assert
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('should not emit a record when tracking an event', () => {
      // Act
      service.trackEvent({ name: 'TestEvent', properties: { userId: '1' } });

      // Assert
      expect(mockEmit).not.toHaveBeenCalled();
    });
  });
});
