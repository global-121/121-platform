import { HttpException, HttpStatus } from '@nestjs/common';

import { env } from '@121-service/src/env';
import { TwilioMode } from '@121-service/src/notifications/enum/twilio-mode.enum';
import { LookupService } from '@121-service/src/notifications/lookup/lookup.service';
import { twilioClient } from '@121-service/src/notifications/twilio.client';

jest.mock('@121-service/src/env', () => ({
  env: { TWILIO_MODE: 'DISABLED' },
}));

jest.mock('@121-service/src/notifications/twilio.client', () => ({
  twilioClient: {
    lookups: {
      v1: {
        phoneNumbers: jest.fn(() => ({
          fetch: jest.fn().mockResolvedValue({ phoneNumber: '+31600000000' }),
        })),
      },
    },
  },
}));

const mockEnv = env as { TWILIO_MODE: string };

describe('LookupService', () => {
  const service = new LookupService();

  beforeEach(() => {
    mockEnv.TWILIO_MODE = TwilioMode.disabled;
    jest.mocked(twilioClient.lookups.v1.phoneNumbers).mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not call the Twilio carrier lookup when Twilio is disabled', async () => {
    // Act
    await service.lookupAndCorrect('+31600000000');

    // Assert
    expect(twilioClient.lookups.v1.phoneNumbers).not.toHaveBeenCalled();
  });

  it.each(['anonymous', '+ANONYMOUS', 'undefined', 'null', ''])(
    'skips Twilio and returns undefined for %s when exceptions are disabled',
    async (phoneNumber) => {
      // Arrange
      mockEnv.TWILIO_MODE = TwilioMode.external;
      const warning = jest.spyOn(console, 'warn').mockImplementation();

      // Act
      const result = await service.lookupAndCorrect(phoneNumber, true);

      // Assert
      expect(result).toBeUndefined();
      expect(twilioClient.lookups.v1.phoneNumbers).not.toHaveBeenCalled();
      expect(warning).toHaveBeenCalledWith(
        'Phone number incorrect. Twilio lookup skipped.',
      );
    },
  );

  it('rejects a phone number without digits when exceptions are enabled', async () => {
    // Arrange
    mockEnv.TWILIO_MODE = TwilioMode.external;
    jest.spyOn(console, 'warn').mockImplementation();

    // Act & Assert
    await expect(service.lookupAndCorrect('anonymous')).rejects.toEqual(
      new HttpException('Phone number incorrect', HttpStatus.BAD_REQUEST),
    );
    expect(twilioClient.lookups.v1.phoneNumbers).not.toHaveBeenCalled();
  });

  it('rejects a phone number without digits when Twilio is disabled', async () => {
    // Arrange
    jest.spyOn(console, 'warn').mockImplementation();

    // Act & Assert
    await expect(service.lookupAndCorrect('null')).rejects.toEqual(
      new HttpException('Phone number incorrect', HttpStatus.BAD_REQUEST),
    );
  });

  it('looks up a phone number containing digits', async () => {
    // Arrange
    mockEnv.TWILIO_MODE = TwilioMode.external;

    // Act
    const result = await service.lookupAndCorrect('0031600000000');

    // Assert
    expect(result).toBe('31600000000');
    expect(twilioClient.lookups.v1.phoneNumbers).toHaveBeenCalledWith(
      '+31600000000',
    );
  });
});
