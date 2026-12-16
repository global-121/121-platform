import {
  createRemoteJWKSet,
  decodeJwt,
  decodeProtectedHeader,
  JWK,
} from 'jose';
import { KeyObject } from 'node:crypto';
import { callbackify } from 'node:util';
import { SecretOrKeyProvider } from 'passport-jwt';

import { AZURE_AD_SIGNING_ALGORITHM } from '@121-service/src/strategies/azure-ad-token.const';
import { isSigningKeyOfTenant } from '@121-service/src/strategies/azure-ad-token-validation.helper';

const MILLISECONDS_BETWEEN_REFRESHES_FOR_UNKNOWN_KEY_IDS = 30_000;
const MILLISECONDS_UNTIL_SIGNING_KEYS_ARE_REFRESHED = 600_000;

const retrieveSigningKeyOfToken = callbackify(
  retrieveSigningKeyOfTokenOrThrow,
);

type PublishedSigningKeys = ReturnType<typeof createRemoteJWKSet>;
type PublishedSigningKey = JWK & { readonly issuer?: unknown };

export function createAzureAdSigningKeyProvider({
  signingKeysUrl,
}: {
  readonly signingKeysUrl: URL;
}): SecretOrKeyProvider {
  // Keeps the complete published key set, so an unknown key id never costs a known key its place
  const publishedSigningKeys = createRemoteJWKSet(signingKeysUrl, {
    cooldownDuration: MILLISECONDS_BETWEEN_REFRESHES_FOR_UNKNOWN_KEY_IDS,
    cacheMaxAge: MILLISECONDS_UNTIL_SIGNING_KEYS_ARE_REFRESHED,
  });

  return (_request, rawJwtToken, done) => {
    retrieveSigningKeyOfToken({ rawJwtToken, publishedSigningKeys }, done);
  };
}

async function retrieveSigningKeyOfTokenOrThrow({
  rawJwtToken,
  publishedSigningKeys,
}: {
  readonly rawJwtToken: string;
  readonly publishedSigningKeys: PublishedSigningKeys;
}): Promise<string> {
  const { kid: keyId } = decodeProtectedHeader(rawJwtToken);
  if (!keyId) {
    throw new Error('Token has no key id');
  }

  const signingKey = await publishedSigningKeys({
    alg: AZURE_AD_SIGNING_ALGORITHM,
    kid: keyId,
  });

  const publishedSigningKey: PublishedSigningKey | undefined =
    publishedSigningKeys
    .jwks()
    ?.keys.find(({ kid }) => kid === keyId);
  if (!publishedSigningKey) {
    throw new Error('Signing key is no longer published');
  }

  // The token is not verified yet. That is safe: the returned key must still verify the signature over this tenant id.
  const { tid: tenantId } = decodeJwt(rawJwtToken);
  if (
    !isSigningKeyOfTenant({
      signingKeyIssuer: publishedSigningKey.issuer,
      tenantId,
    })
  ) {
    throw new Error('Signing key may not be used by the tenant of the token');
  }

  return KeyObject.from(signingKey)
    .export({ type: 'spki', format: 'pem' })
    .toString();
}
