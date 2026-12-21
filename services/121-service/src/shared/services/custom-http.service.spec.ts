import { HttpService } from '@nestjs/axios';
import { HttpStatus } from '@nestjs/common';
import type { Logger } from '@opentelemetry/api-logs';
import { SeverityNumber } from '@opentelemetry/api-logs';
import fs from 'node:fs';
import https from 'node:https';
import { of, throwError } from 'rxjs';

import { SensitivePiiValue } from '@121-service/src/shared/consts/sensitive-pii-value.class';
import { CookieNames } from '@121-service/src/shared/enum/cookie.enums';
import { CustomHttpService } from '@121-service/src/shared/services/custom-http.service';
import { buildTemplateLoginOneTimePassword } from '@121-service/src/user/user-emails/templates/login-one-time-password.template';

jest.mock('fs');

const createTelemetryLogger = (): Logger & { emit: jest.Mock } => ({
  emit: jest.fn(),
  enabled: jest.fn().mockReturnValue(true),
});

describe('CustomHttpService', () => {
  let service: CustomHttpService;

  beforeEach(() => {
    service = new CustomHttpService({} as any);
  });

  describe('post data with SensitiveValue fields', () => {
    let httpServicePostMock: jest.Mock;
    let emitLogRecordMock: jest.Mock;

    beforeEach(() => {
      httpServicePostMock = jest
        .fn()
        .mockReturnValue(of({ status: 200, statusText: 'OK', data: {} }));
      const telemetryLogger = createTelemetryLogger();
      emitLogRecordMock = telemetryLogger.emit;

      service = new CustomHttpService({
        post: httpServicePostMock,
      } as unknown as HttpService);

      service.telemetryLogger = telemetryLogger;
    });

    it('should send SensitivePiiValue fields unwrapped while masking them in the log', async () => {
      // Arrange
      const payload = {
        SenderFullName: new SensitivePiiValue('John Doe'),
        ReferenceNumber: 'RC-TEST-1',
      };

      // Act
      await service.post('https://example.com', payload);

      // Assert
      const sentPayload = httpServicePostMock.mock.calls[0][1];
      expect(sentPayload).toEqual({
        SenderFullName: 'John Doe',
        ReferenceNumber: 'RC-TEST-1',
      });

      const loggedMessage = emitLogRecordMock.mock.calls[0][0].body;
      expect(loggedMessage).not.toContain('John Doe');
      expect(loggedMessage).toContain('*****Doe');
    });

    it('should send non-plain object payload unmodified', async () => {
      // Arrange
      const payload = new FormData();
      payload.append('file', 'content');

      // Act
      await service.post('https://example.com', payload);

      // Assert
      const sentPayload = httpServicePostMock.mock.calls[0][1];
      expect(sentPayload).toBe(payload);
    });

    it('should send an email payload with a password unmodified while redacting the password in the log', async () => {
      // Arrange
      const password = 'temp-pass-123';
      const payload = {
        message: {
          subject: '121 Portal account created',
          body: {
            contentType: 'HTML',
            content: `<p>Username: user@example.org<br>\nPassword: <code>${password}</code></p>`,
          },
          toRecipients: [{ emailAddress: { address: 'user@example.org' } }],
        },
        saveToSentItems: false,
      };

      // Act
      await service.post('https://email.example.net/api/sendMail', payload);

      // Assert
      const sentPayload = httpServicePostMock.mock.calls[0][1];
      expect(sentPayload.message.body.content).toContain(password);

      const loggedMessage = emitLogRecordMock.mock.calls[0][0].body;
      expect(loggedMessage).not.toContain(password);
      expect(loggedMessage).toContain('Password: <code>**REDACTED**</code>');
    });

    describe('with a login one-time password email payload', () => {
      const oneTimePassword = '4A1RQ9';
      const { subject, body } = buildTemplateLoginOneTimePassword({
        email: 'user@example.org',
        recipientName: 'Jane',
        oneTimePassword,
        expirationMinutes: 10,
      });
      const payload = {
        message: {
          subject,
          body: { contentType: 'HTML', content: body },
          toRecipients: [{ emailAddress: { address: 'user@example.org' } }],
        },
        saveToSentItems: false,
      };

      it('should send the one-time password unmodified while redacting it in the success log', async () => {
        // Act
        await service.post('https://email.example.net/api/sendMail', payload);

        // Assert
        const sentPayload = httpServicePostMock.mock.calls[0][1];
        expect(sentPayload.message.body.content).toContain(oneTimePassword);
        const loggedMessage = emitLogRecordMock.mock.calls[0][0].body;
        expect(loggedMessage).not.toContain(oneTimePassword);
        expect(loggedMessage).toContain('**REDACTED**');
      });

      it('should send the one-time password unmodified while redacting it in the failure log', async () => {
        // Arrange
        httpServicePostMock.mockReturnValue(
          throwError(() => ({
            response: {
              status: HttpStatus.BAD_REQUEST,
              statusText: 'Bad Request',
              data: {},
            },
          })),
        );

        // Act
        await service.post('https://email.example.net/api/sendMail', payload);

        // Assert
        const sentPayload = httpServicePostMock.mock.calls[0][1];
        expect(sentPayload.message.body.content).toContain(oneTimePassword);
        const loggedMessage = emitLogRecordMock.mock.calls[0][0].body;
        expect(loggedMessage).not.toContain(oneTimePassword);
        expect(loggedMessage).toContain('**REDACTED**');
      });
    });
  });

  describe('remove sensitive values from logging', () => {
    let emitLogRecordMock: jest.Mock;

    beforeEach(() => {
      const telemetryLogger = createTelemetryLogger();
      emitLogRecordMock = telemetryLogger.emit;
      service.telemetryLogger = telemetryLogger;
    });

    const getTrackedMessage = (): string =>
      emitLogRecordMock.mock.calls[0][0].body;

    const getTrackedPayload = (): Record<string, any> =>
      JSON.parse(getTrackedMessage().match(/Payload: (.*?) - Response:/)![1]);

    const logWithPayload = (payload: object) =>
      service.logMessageRequest(
        { url: 'https://example.com', payload },
        { status: 200, statusText: 'OK', data: {} },
      );

    it('should redact top-level password', () => {
      // Arrange
      const payload = { password: 'super-secret' };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload().password).toMatchInlineSnapshot(
        `"**REDACTED**"`,
      );
    });

    it('should mask top-level username', () => {
      // Arrange
      const payload = { username: 'john-doe' };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload().username).toMatchInlineSnapshot(`"joh*****"`);
    });

    it('should redact nested password inside settings object', () => {
      // Arrange
      const payload = {
        settings: { username: 'john', password: 'nested-secret' },
      };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload().settings.password).toMatchInlineSnapshot(
        `"**REDACTED**"`,
      );
    });

    it('should mask nested username inside settings object', () => {
      // Arrange
      const payload = { settings: { username: 'john-doe' } };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload().settings.username).toMatchInlineSnapshot(
        `"joh*****"`,
      );
    });

    it('should redact cookie names', () => {
      // Arrange
      const payload = {
        [CookieNames.general]: 'cookie-value',
        [CookieNames.portal]: 'portal-value',
      };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload()[CookieNames.general]).toMatchInlineSnapshot(
        `"**REDACTED**"`,
      );
      expect(getTrackedPayload()[CookieNames.portal]).toMatchInlineSnapshot(
        `"**REDACTED**"`,
      );
    });

    it('should leave non-sensitive properties unchanged', () => {
      // Arrange
      const payload = { name: 'test-webhook', active: true };

      // Act
      logWithPayload(payload);

      // Assert
      expect(getTrackedPayload().name).toMatchInlineSnapshot(`"test-webhook"`);
    });
  });

  describe('createHttpsAgentWithCertificate', () => {
    it('should create an HTTPS agent with a certificate and passphrase', () => {
      const certificatePath = 'path/to/certificate.p12';
      const password = 'test-password';
      const dummyCertificate = Buffer.from('dummy-certificate');

      (fs.readFileSync as jest.Mock).mockReturnValue(dummyCertificate);

      const agent = service.createHttpsAgentWithCertificate(
        certificatePath,
        password,
      );

      expect(agent).toBeInstanceOf(https.Agent);
      expect(agent.options.pfx).toBe(dummyCertificate);
      expect(agent.options.passphrase).toBe(password);
    });

    it('should create an HTTPS agent with a certificate without passphrase', () => {
      const certificatePath = 'path/to/certificate.p12';
      const dummyCertificate = Buffer.from('dummy-certificate');

      (fs.readFileSync as jest.Mock).mockReturnValue(dummyCertificate);

      const agent = service.createHttpsAgentWithCertificate(certificatePath);

      expect(agent).toBeInstanceOf(https.Agent);
      expect(agent.options.pfx).toBe(dummyCertificate);
      expect(agent.options.passphrase).toBeUndefined();
    });
  });

  describe('createHttpsAgentWithWeakSelfSignedCertificateOnly', () => {
    it('should create an HTTPS agent with a self-signed certificate and extra options', () => {
      const certificatePath = 'path/to/certificate.crt';
      const dummyCertificate = Buffer.from('dummy-ca-certificate');
      const extraOpts = { keepAlive: true, maxSockets: 50 };

      (fs.readFileSync as jest.Mock).mockReturnValue(dummyCertificate);

      const agent = service.createHttpsAgentWithWeakSelfSignedCertificateOnly(
        certificatePath,
        extraOpts,
      );

      expect(agent).toBeInstanceOf(https.Agent);
      expect(agent.options.ca).toBe(dummyCertificate);
      expect(agent.options.keepAlive).toBe(true);
      expect(agent.options.maxSockets).toBe(50);
    });

    it('should throw an error if self-signed certificate file is not found', () => {
      const certificatePath = 'path/to/nonexistent.crt';
      const fileError = new Error('ENOENT: no such file or directory');

      (fs.readFileSync as jest.Mock).mockImplementation(() => {
        throw fileError;
      });

      expect(() => {
        service.createHttpsAgentWithWeakSelfSignedCertificateOnly(
          certificatePath,
        );
      }).toThrowErrorMatchingInlineSnapshot(`
       "Certificate not found at: path/to/nonexistent.crt
       Cause: ENOENT: no such file or directory"
      `);
    });
  });

  describe('logMessageRequest', () => {
    const mockEmit = jest.fn();

    const getTracedMessage = (): string => mockEmit.mock.calls[0][0].body;

    beforeEach(() => {
      jest.clearAllMocks();
      service.telemetryLogger = {
        emit: mockEmit,
        enabled: jest.fn().mockReturnValue(true),
      };
    });

    it.each([
      {
        caseName: 'password value',
        sensitiveValue: 'super-secret-password',
        request: {
          url: 'http://example.com/api',
          payload: { password: 'super-secret-password' },
        },
        response: { status: HttpStatus.OK, statusText: 'OK', data: {} },
      },
      {
        caseName: 'Authorization header value',
        sensitiveValue: 'Bearer super-secret-token-value',
        request: {
          url: 'http://example.com/api',
          payload: { Authorization: 'Bearer super-secret-token-value' },
        },
        response: { status: HttpStatus.OK, statusText: 'OK', data: {} },
      },
      {
        caseName: 'access_token value',
        sensitiveValue: 'eyJhbGciOiJSUzI1NiJ9.sensitive-token-value',
        request: {
          url: 'http://example.com/api',
          payload: {
            access_token: 'eyJhbGciOiJSUzI1NiJ9.sensitive-token-value',
          },
        },
        response: { status: HttpStatus.OK, statusText: 'OK', data: {} },
      },
      {
        caseName: `${CookieNames.general} cookie value`,
        sensitiveValue: `${CookieNames.general}=secret-session-value`,
        request: { url: 'http://example.com/api', payload: null },
        response: {
          status: HttpStatus.OK,
          statusText: 'OK',
          data: {
            [CookieNames.general]: `${CookieNames.general}=secret-session-value`,
          },
        },
      },
      {
        caseName: `${CookieNames.portal} cookie value`,
        sensitiveValue: `${CookieNames.portal}=secret-portal-value`,
        request: { url: 'http://example.com/api', payload: null },
        response: {
          status: HttpStatus.OK,
          statusText: 'OK',
          data: {
            [CookieNames.portal]: `${CookieNames.portal}=secret-portal-value`,
          },
        },
      },
    ])(
      'should not include the actual $caseName in the logged message',
      ({ request, response, sensitiveValue }) => {
        // Act
        service.logMessageRequest(request, response);

        // Assert
        expect(getTracedMessage()).not.toContain(sensitiveValue);
        expect(getTracedMessage()).toContain('**REDACTED**');
      },
    );

    it('should mask the username but still include its first characters in the logged message', () => {
      service.logMessageRequest(
        {
          url: 'http://example.com/api',
          payload: { username: 'user@example.com', password: 'secret' },
        },
        { status: HttpStatus.OK, statusText: 'OK', data: {} },
      );

      expect(getTracedMessage()).toContain('use'); // First 3 characters are kept
      expect(getTracedMessage()).not.toContain('user@example.com'); // Full value is not present
    });

    it('should still include non-sensitive data in the logged message', () => {
      service.logMessageRequest(
        {
          url: 'http://example.com/api',
          payload: { transactionReference: 'TXN-12345', amount: 100 },
        },
        {
          status: HttpStatus.OK,
          statusText: 'OK',
          data: { resultCode: 'SUCCESS' },
        },
      );

      expect(getTracedMessage()).toContain('TXN-12345');
      expect(getTracedMessage()).toContain('SUCCESS');
    });

    it('should not mutate the original request payload object', () => {
      const originalPayload = {
        password: 'secret',
        access_token: 'token',
        username: 'user@example.com',
        amount: 42,
      };
      const payloadCopy = { ...originalPayload };

      service.logMessageRequest(
        { url: 'http://example.com/api', payload: originalPayload },
        { status: HttpStatus.OK, statusText: 'OK', data: {} },
      );

      expect(originalPayload).toEqual(payloadCopy);
    });

    it('should handle a null payload without throwing', () => {
      expect(() => {
        service.logMessageRequest(
          { url: 'http://example.com/api', payload: null },
          { status: HttpStatus.OK, statusText: 'OK', data: null },
        );
      }).not.toThrow();
    });

    it('should redact passwords embedded in HTML email bodies', () => {
      // Arrange
      const password = 'ABCXXXXXXXXXXXXXXXXXXXXXX';
      const payload = {
        message: {
          subject: '121 Portal password reset',
          body: {
            contentType: 'HTML',
            content: `<p>Username: user@example.org<br>\nPassword: <code>${password}</code></p>`,
          },
          toRecipients: [{ emailAddress: { address: 'user@example.org' } }],
        },
        saveToSentItems: false,
      };

      // Act
      service.logMessageRequest(
        { url: 'https://email.example.net/api/sendMail', payload },
        { status: HttpStatus.ACCEPTED, statusText: 'Accepted', data: {} },
      );

      // Assert
      expect(getTracedMessage()).not.toContain(password);
      expect(getTracedMessage()).toContain(
        'Password: <code>**REDACTED**</code>',
      );
    });
  });

  describe('logErrorRequest', () => {
    const mockEmit = jest.fn();

    const getExceptionMessage = (): string => mockEmit.mock.calls[0][0].body;

    beforeEach(() => {
      jest.clearAllMocks();
      service.telemetryLogger = {
        emit: mockEmit,
        enabled: jest.fn().mockReturnValue(true),
      };
    });

    it.each([
      {
        caseName: 'password value',
        sensitiveValue: 'super-secret-password',
        request: {
          url: 'http://example.com/api',
          payload: { password: 'super-secret-password' },
        },
        errorResponse: {
          status: HttpStatus.UNAUTHORIZED,
          statusText: 'Unauthorized',
          data: {},
        },
      },
      {
        caseName: 'access_token value',
        sensitiveValue: 'eyJhbGciOiJSUzI1NiJ9.sensitive-token-value',
        request: { url: 'http://example.com/api', payload: null },
        errorResponse: {
          status: HttpStatus.UNAUTHORIZED,
          statusText: 'Unauthorized',
          data: { access_token: 'eyJhbGciOiJSUzI1NiJ9.sensitive-token-value' },
        },
      },
      {
        caseName: `${CookieNames.general} cookie value`,
        sensitiveValue: `${CookieNames.general}=secret-session-value`,
        request: { url: 'http://example.com/api', payload: null },
        errorResponse: {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          statusText: 'Internal Server Error',
          data: {
            [CookieNames.general]: `${CookieNames.general}=secret-session-value`,
          },
        },
      },
      {
        caseName: `${CookieNames.portal} cookie value`,
        sensitiveValue: `${CookieNames.portal}=secret-portal-value`,
        request: { url: 'http://example.com/api', payload: null },
        errorResponse: {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          statusText: 'Internal Server Error',
          data: {
            [CookieNames.portal]: `${CookieNames.portal}=secret-portal-value`,
          },
        },
      },
    ])(
      'should not include the actual $caseName in the logged error',
      ({ request, errorResponse, sensitiveValue }) => {
        // Act
        service.logErrorRequest(request, errorResponse);

        // Assert
        expect(mockEmit.mock.calls[0][0]).toMatchObject({
          severityNumber: SeverityNumber.ERROR,
          severityText: 'ERROR',
        });
        expect(getExceptionMessage()).not.toContain(sensitiveValue);
        expect(getExceptionMessage()).toContain('**REDACTED**');
      },
    );

    it('should mask the username but still include its first characters in the logged error', () => {
      service.logErrorRequest(
        {
          url: 'http://example.com/api',
          payload: { username: 'user@example.com', password: 'secret' },
        },
        {
          status: HttpStatus.UNAUTHORIZED,
          statusText: 'Unauthorized',
          data: {},
        },
      );

      expect(getExceptionMessage()).toContain('use'); // First 3 characters are kept
      expect(getExceptionMessage()).not.toContain('user@example.com'); // Full value is not present
    });

    it('should still include non-sensitive data in the logged error', () => {
      service.logErrorRequest(
        {
          url: 'http://example.com/api',
          payload: { transactionReference: 'TXN-12345' },
        },
        {
          status: HttpStatus.BAD_REQUEST,
          statusText: 'Bad Request',
          data: { errorCode: 'INVALID_AMOUNT' },
        },
      );

      expect(getExceptionMessage()).toContain('TXN-12345');
      expect(getExceptionMessage()).toContain('INVALID_AMOUNT');
    });

    it('should not mutate the original request payload object', () => {
      const originalPayload = {
        password: 'secret',
        access_token: 'token',
        username: 'user@example.com',
        amount: 42,
      };
      const payloadCopy = { ...originalPayload };

      service.logErrorRequest(
        { url: 'http://example.com/api', payload: originalPayload },
        {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          statusText: 'Internal Server Error',
          data: {},
        },
      );

      expect(originalPayload).toEqual(payloadCopy);
    });

    it('should handle a null payload and null error data without throwing', () => {
      expect(() => {
        service.logErrorRequest(
          { url: 'http://example.com/api', payload: null },
          {
            status: HttpStatus.INTERNAL_SERVER_ERROR,
            statusText: 'Internal Server Error',
            data: null,
          },
        );
      }).not.toThrow();
    });

    it('should redact passwords embedded in HTML email bodies', () => {
      // Arrange
      const password = 'ABCXXXXXXXXXXXXXXXXXXXXXX';
      const payload = {
        message: {
          subject: '121 Portal password reset',
          body: {
            contentType: 'HTML',
            content: `<p>Username: user@example.org<br>\nPassword: <code>${password}</code></p>`,
          },
          toRecipients: [{ emailAddress: { address: 'user@example.org' } }],
        },
        saveToSentItems: false,
      };

      // Act
      service.logErrorRequest(
        { url: 'https://email.example.net/api/sendMail', payload },
        {
          status: HttpStatus.BAD_REQUEST,
          statusText: 'Bad Request',
          data: {},
        },
      );

      // Assert
      expect(getExceptionMessage()).not.toContain(password);
      expect(getExceptionMessage()).toContain(
        'Password: <code>**REDACTED**</code>',
      );
    });
  });
});
