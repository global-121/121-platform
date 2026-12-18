import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';

import { DeleteApiKeyParams } from '@121-service/src/user/user-api-keys/interfaces/delete-api-key-params.interface';
import { GenerateApiKeyResult } from '@121-service/src/user/user-api-keys/interfaces/generate-api-key-result.interface';
import { GetUserIdByApiKeyParams } from '@121-service/src/user/user-api-keys/interfaces/get-user-id-by-api-key-params.interface';
import { GetUserIdByApiKeyResult } from '@121-service/src/user/user-api-keys/interfaces/get-user-id-by-api-key-result.interface';
import {
  API_KEY_BYTE_LENGTH,
  API_KEY_PATTERN,
} from '@121-service/src/user/user-api-keys/user-api-key.const';
import { UserApiKeyRepository } from '@121-service/src/user/user-api-keys/user-api-key.repository';

@Injectable()
export class UserApiKeysService {
  public constructor(
    private readonly userApiKeyRepository: UserApiKeyRepository,
  ) {}

  public generateApiKey(): GenerateApiKeyResult {
    const apiKey = crypto
      .randomBytes(API_KEY_BYTE_LENGTH)
      .toString('base64url');
    return { apiKey, hashedApiKey: this.hashApiKey({ apiKey }) };
  }

  public async deleteApiKey({ userId }: DeleteApiKeyParams): Promise<void> {
    await this.userApiKeyRepository.deleteForUser({ userId });
  }

  private hashApiKey({ apiKey }: { apiKey: string }): string {
    return crypto.createHash('sha256').update(apiKey).digest('hex');
  }

  public async getUserIdByApiKey({
    apiKey,
  }: GetUserIdByApiKeyParams): Promise<GetUserIdByApiKeyResult | undefined> {
    if (!API_KEY_PATTERN.test(apiKey)) {
      return;
    }

    const userApiKey = await this.userApiKeyRepository.getByApiKey({
      apiKey: this.hashApiKey({ apiKey }),
    });

    if (!userApiKey) {
      return;
    }

    return { userId: userApiKey.userId };
  }
}
