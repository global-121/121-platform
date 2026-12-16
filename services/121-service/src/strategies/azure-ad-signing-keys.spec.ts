import { generateKeyPairSync, KeyObject } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { SecretOrKeyProvider } from 'passport-jwt';

import { createAzureAdSigningKeyProvider } from '@121-service/src/strategies/azure-ad-signing-keys';

const tenantId = '11111111-1111-4111-8111-111111111111';
const otherTenantId = '22222222-2222-4222-8222-222222222222';
const issuerForEveryTenant =
  'https://login.microsoftonline.com/{tenantid}/v2.0';
const millisecondsBetweenRefreshesForUnknownKeyIds = 30_000;
const millisecondsUntilSigningKeysAreRefreshed = 600_000;

interface PublishedKey {
  readonly publicKey: KeyObject;
  readonly publishedKey: Record<string, unknown>;
}

function createPublishedKey({
  keyId,
  issuer = issuerForEveryTenant,
}: {
  keyId: string;
  issuer?: string;
}): PublishedKey {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    publicKey,
    publishedKey: {
      ...publicKey.export({ format: 'jwk' }),
      kid: keyId,
      use: 'sig',
      issuer,
    },
  };
}

function createUnsignedToken({
  header,
  claims = { tid: tenantId },
}: {
  header: Record<string, unknown>;
  claims?: Record<string, unknown>;
}): string {
  const encodedParts = [header, claims].map((part) =>
    Buffer.from(JSON.stringify(part)).toString('base64url'),
  );
  return [...encodedParts, 'signature'].join('.');
}

function toPem({ publicKey }: { publicKey: KeyObject }): string {
  return publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

describe('Azure AD signing keys', () => {
  const keyForEveryTenant = createPublishedKey({ keyId: 'key-every-tenant' });
  const keyOfOtherTenant = createPublishedKey({
    keyId: 'key-other-tenant',
    issuer: `https://login.microsoftonline.com/${otherTenantId}/v2.0`,
  });
  const newlyPublishedKey = createPublishedKey({ keyId: 'key-new' });

  let server: Server;
  let publishedKeys: Record<string, unknown>[];
  let isSigningKeysEndpointAvailable: boolean;
  let numberOfRetrievals: number;
  let millisecondsPassed: number;
  let signingKeyProvider: SecretOrKeyProvider;

  const getSigningKey = ({
    token,
  }: {
    token: string;
  }): Promise<string | Buffer | undefined> =>
    new Promise((resolve) => {
      signingKeyProvider({}, token, (_error, signingKey) =>
        resolve(signingKey),
      );
    });

  const getSigningKeyForKeyId = ({
    keyId,
    tokenTenantId = tenantId,
  }: {
    keyId: string;
    tokenTenantId?: string;
  }): Promise<string | Buffer | undefined> =>
    getSigningKey({
      token: createUnsignedToken({
        header: { alg: 'RS256', kid: keyId },
        claims: { tid: tokenTenantId },
      }),
    });

  beforeAll(async () => {
    server = createServer((_request, response) => {
      numberOfRetrievals++;
      if (!isSigningKeysEndpointAvailable) {
        response.statusCode = 503;
        response.end();
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ keys: publishedKeys }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    publishedKeys = [
      keyForEveryTenant.publishedKey,
      keyOfOtherTenant.publishedKey,
    ];
    isSigningKeysEndpointAvailable = true;
    numberOfRetrievals = 0;
    millisecondsPassed = 0;

    const getRealTime = Date.now.bind(Date);
    jest
      .spyOn(Date, 'now')
      .mockImplementation(() => getRealTime() + millisecondsPassed);

    const { port } = server.address() as AddressInfo;
    signingKeyProvider = createAzureAdSigningKeyProvider({
      signingKeysUrl: new URL(`http://127.0.0.1:${port}/keys`),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('published keys', () => {
    it('should return the published key of a token', async () => {
      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-every-tenant',
      });

      // Assert
      expect(signingKey).toBe(toPem(keyForEveryTenant));
    });

    it('should return no key for an unknown key id', async () => {
      // Act
      const signingKey = await getSigningKeyForKeyId({ keyId: 'unknown' });

      // Assert
      expect(signingKey).toBeUndefined();
    });

    it('should return no key when the published keys cannot be retrieved', async () => {
      // Arrange
      isSigningKeysEndpointAvailable = false;

      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-every-tenant',
      });

      // Assert
      expect(signingKey).toBeUndefined();
    });
  });

  describe('many requests with unknown key ids', () => {
    const requestUnknownKeyIds = async (): Promise<void> => {
      for (let attempt = 0; attempt < 50; attempt++) {
        await getSigningKeyForKeyId({ keyId: `unknown-${attempt}` });
      }
    };

    it('should still return a published key that was not requested before', async () => {
      // Arrange
      await requestUnknownKeyIds();

      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-every-tenant',
      });

      // Assert
      expect(signingKey).toBe(toPem(keyForEveryTenant));
    });

    it('should retrieve the published keys only once', async () => {
      // Act
      await requestUnknownKeyIds();

      // Assert
      expect(numberOfRetrievals).toBe(1);
    });

    it('should retrieve the published keys once more after the refresh interval', async () => {
      // Arrange
      await requestUnknownKeyIds();
      millisecondsPassed = millisecondsBetweenRefreshesForUnknownKeyIds;

      // Act
      await requestUnknownKeyIds();

      // Assert
      expect(numberOfRetrievals).toBe(2);
    });
  });

  describe('key rotation', () => {
    beforeEach(async () => {
      await getSigningKeyForKeyId({ keyId: 'key-every-tenant' });
      publishedKeys = [newlyPublishedKey.publishedKey];
    });

    it('should return a newly published key after the refresh interval', async () => {
      // Arrange
      millisecondsPassed = millisecondsBetweenRefreshesForUnknownKeyIds;

      // Act
      const signingKey = await getSigningKeyForKeyId({ keyId: 'key-new' });

      // Assert
      expect(signingKey).toBe(toPem(newlyPublishedKey));
    });

    it('should not return a newly published key within the refresh interval', async () => {
      // Arrange
      millisecondsPassed = millisecondsBetweenRefreshesForUnknownKeyIds - 5_000;

      // Act
      const signingKey = await getSigningKeyForKeyId({ keyId: 'key-new' });

      // Assert
      expect(signingKey).toBeUndefined();
    });

    it('should no longer return a key that is not published anymore', async () => {
      // Arrange
      millisecondsPassed = millisecondsUntilSigningKeysAreRefreshed;

      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-every-tenant',
      });

      // Assert
      expect(signingKey).toBeUndefined();
    });
  });

  describe('tenant of a signing key', () => {
    it('should return a key of one tenant for a token of that tenant', async () => {
      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-other-tenant',
        tokenTenantId: otherTenantId,
      });

      // Assert
      expect(signingKey).toBe(toPem(keyOfOtherTenant));
    });

    it('should return no key of one tenant for a token of another tenant', async () => {
      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-other-tenant',
        tokenTenantId: tenantId,
      });

      // Assert
      expect(signingKey).toBeUndefined();
    });

    it('should return no key when the published key has no issuer', async () => {
      // Arrange
      const { issuer: _issuer, ...publishedKeyWithoutIssuer } =
        keyForEveryTenant.publishedKey;
      publishedKeys = [publishedKeyWithoutIssuer];

      // Act
      const signingKey = await getSigningKeyForKeyId({
        keyId: 'key-every-tenant',
      });

      // Assert
      expect(signingKey).toBeUndefined();
    });
  });

  describe('tokens that cannot be matched to a key', () => {
    it.each([
      {
        scenario: 'a token without key id',
        token: createUnsignedToken({ header: { alg: 'RS256' } }),
      },
      {
        scenario: 'a token without tenant id',
        token: createUnsignedToken({
          header: { alg: 'RS256', kid: 'key-every-tenant' },
          claims: {},
        }),
      },
      { scenario: 'a value that is not a token', token: 'not-a-token' },
    ])('should return no key for $scenario', async ({ token }) => {
      // Act
      const signingKey = await getSigningKey({ token });

      // Assert
      expect(signingKey).toBeUndefined();
    });
  });
});
