import { Test, TestingModule } from '@nestjs/testing';
import crypto from 'node:crypto';

import { UserApiKeyEntity } from '@121-service/src/user/user-api-keys/user-api-key.entity';
import { UserApiKeyRepository } from '@121-service/src/user/user-api-keys/user-api-key.repository';
import { UserApiKeysService } from '@121-service/src/user/user-api-keys/user-api-keys.service';

describe('UserApiKeysService', () => {
  let service: UserApiKeysService;
  let userApiKeyRepository: jest.Mocked<UserApiKeyRepository>;

  const hashApiKey = ({ apiKey }: { apiKey: string }): string =>
    crypto.createHash('sha256').update(apiKey).digest('hex');

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserApiKeysService,
        {
          provide: UserApiKeyRepository,
          useValue: {
            deleteForUser: jest.fn(),
            getByApiKey: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(UserApiKeysService);
    userApiKeyRepository = module.get(UserApiKeyRepository);
  });

  describe('when generating an API key', () => {
    it('returns a 256-bit base64url encoded key', () => {
      // Act
      const { apiKey } = service.generateApiKey();

      // Assert
      expect(apiKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('returns the SHA-256 hash of the key to store', () => {
      // Act
      const { apiKey, hashedApiKey } = service.generateApiKey();

      // Assert
      expect(hashedApiKey).toBe(hashApiKey({ apiKey }));
    });

    it('returns a different key on every call', () => {
      // Act
      const { apiKey: firstApiKey } = service.generateApiKey();
      const { apiKey: secondApiKey } = service.generateApiKey();

      // Assert
      expect(firstApiKey).not.toBe(secondApiKey);
    });
  });

  describe('when deleting an API key', () => {
    it('deletes the stored key of the user', async () => {
      // Act
      await service.deleteApiKey({ userId: 1 });

      // Assert
      expect(userApiKeyRepository.deleteForUser).toHaveBeenCalledWith({
        userId: 1,
      });
    });
  });

  describe('when getting a user id by API key', () => {
    it('looks up the hash of the key and returns the user id', async () => {
      // Arrange
      const { apiKey } = service.generateApiKey();
      userApiKeyRepository.getByApiKey.mockResolvedValue({
        userId: 3,
      } as UserApiKeyEntity);

      // Act
      const result = await service.getUserIdByApiKey({ apiKey });

      // Assert
      expect(userApiKeyRepository.getByApiKey).toHaveBeenCalledWith({
        apiKey: hashApiKey({ apiKey }),
      });
      expect(result).toEqual({ userId: 3 });
    });

    it('returns undefined when the key is unknown', async () => {
      // Arrange
      userApiKeyRepository.getByApiKey.mockResolvedValue(null);

      // Act
      const result = await service.getUserIdByApiKey(service.generateApiKey());

      // Assert
      expect(result).toBeUndefined();
    });

    it('returns undefined without a lookup when the key does not have the format of an API key', async () => {
      // Act
      const result = await service.getUserIdByApiKey({
        apiKey: 'not-an-api-key',
      });

      // Assert
      expect(result).toBeUndefined();
      expect(userApiKeyRepository.getByApiKey).not.toHaveBeenCalled();
    });
  });
});
