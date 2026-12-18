import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';

import { HeaderApiKeyPassportStrategy } from '@121-service/src/strategies/header-api-key.passport-strategy';

describe('HeaderApiKeyPassportStrategy', () => {
  const apiKey = 'test-api-key';
  const user = { id: 1 };

  let verify: jest.Mock;
  let strategy: HeaderApiKeyPassportStrategy;

  const createRequest = ({
    headers,
  }: {
    headers: Record<string, string>;
  }): Request => ({ headers }) as unknown as Request;

  beforeEach(() => {
    verify = jest.fn();
    strategy = new HeaderApiKeyPassportStrategy(
      { headerName: 'X-Api-Key' },
      verify,
    );
    // Passport adds these outcome functions to a strategy at runtime
    strategy.success = jest.fn();
    strategy.fail = jest.fn();
    strategy.error = jest.fn();
  });

  describe('when the request has no API key', () => {
    it('fails without verifying, so the next strategy can authenticate the request', () => {
      // Act
      strategy.authenticate(createRequest({ headers: {} }));

      // Assert
      expect(strategy.fail).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
      expect(verify).not.toHaveBeenCalled();
      expect(strategy.error).not.toHaveBeenCalled();
    });

    it('treats an empty API key header as no API key', () => {
      // Act
      strategy.authenticate(createRequest({ headers: { 'x-api-key': '' } }));

      // Assert
      expect(strategy.fail).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
      expect(verify).not.toHaveBeenCalled();
    });
  });

  describe('when the request has an API key', () => {
    const request = createRequest({ headers: { 'x-api-key': apiKey } });

    it('verifies the API key from the header together with the request', () => {
      // Act
      strategy.authenticate(request);

      // Assert
      expect(verify).toHaveBeenCalledWith(
        request,
        apiKey,
        expect.any(Function),
      );
    });

    it('authenticates the request as the verified user', () => {
      // Arrange
      verify.mockImplementation((_request, _apiKey, verified) =>
        verified(null, user),
      );

      // Act
      strategy.authenticate(request);

      // Assert
      expect(strategy.success).toHaveBeenCalledWith(user);
      expect(strategy.fail).not.toHaveBeenCalled();
    });

    it('fails when verifying yields no user', () => {
      // Arrange
      verify.mockImplementation((_request, _apiKey, verified) =>
        verified(null, undefined),
      );

      // Act
      strategy.authenticate(request);

      // Assert
      expect(strategy.fail).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
      expect(strategy.success).not.toHaveBeenCalled();
    });

    it('stops authentication with the error when verifying fails with an error', () => {
      // Arrange
      const verifyError = new Error('Verifying failed');
      verify.mockImplementation((_request, _apiKey, verified) =>
        verified(verifyError),
      );

      // Act
      strategy.authenticate(request);

      // Assert
      expect(strategy.error).toHaveBeenCalledWith(verifyError);
      expect(strategy.success).not.toHaveBeenCalled();
      expect(strategy.fail).not.toHaveBeenCalled();
    });
  });
});
