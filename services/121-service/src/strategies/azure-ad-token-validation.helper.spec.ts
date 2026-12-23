import {
  hasRequiredScope,
  isIssuedByTenantOfToken,
  isSigningKeyOfTenant,
} from '@121-service/src/strategies/azure-ad-token-validation.helper';

const tenantId = '11111111-1111-4111-8111-111111111111';
const otherTenantId = '22222222-2222-4222-8222-222222222222';

describe('Azure AD token validation', () => {
  describe('issuer of a token', () => {
    it.each([
      {
        scenario: 'the version 2 issuer of the tenant',
        issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
        tenantId,
        expected: true,
      },
      {
        scenario: 'the version 1 issuer of the tenant',
        issuer: `https://sts.windows.net/${tenantId}/`,
        tenantId,
        expected: true,
      },
      {
        scenario: 'the issuer of another tenant',
        issuer: `https://login.microsoftonline.com/${otherTenantId}/v2.0`,
        tenantId,
        expected: false,
      },
      {
        scenario: 'an issuer on another host',
        issuer: `https://login.example.com/${tenantId}/v2.0`,
        tenantId,
        expected: false,
      },
      {
        scenario: 'an issuer with extra characters',
        issuer: `https://login.microsoftonline.com/${tenantId}/v2.0/`,
        tenantId,
        expected: false,
      },
      { scenario: 'a missing issuer', issuer: undefined, tenantId, expected: false },
      {
        scenario: 'an issuer that is not text',
        issuer: [`https://login.microsoftonline.com/${tenantId}/v2.0`],
        tenantId,
        expected: false,
      },
      {
        scenario: 'a missing tenant id',
        issuer: 'https://login.microsoftonline.com/undefined/v2.0',
        tenantId: undefined,
        expected: false,
      },
      {
        scenario: 'an empty tenant id',
        issuer: 'https://login.microsoftonline.com//v2.0',
        tenantId: '',
        expected: false,
      },
      {
        scenario: 'a tenant id that is not text',
        issuer: 'https://login.microsoftonline.com/1/v2.0',
        tenantId: 1,
        expected: false,
      },
    ])(
      'should return $expected for $scenario',
      ({ issuer, tenantId, expected }) => {
        // Act
        const result = isIssuedByTenantOfToken({ issuer, tenantId });

        // Assert
        expect(result).toBe(expected);
      },
    );
  });

  describe('issuer of a signing key', () => {
    it.each([
      {
        scenario: 'a key for every tenant',
        signingKeyIssuer: 'https://login.microsoftonline.com/{tenantid}/v2.0',
        tenantId,
        expected: true,
      },
      {
        scenario: 'a key for every tenant with a differently cased placeholder',
        signingKeyIssuer: 'https://login.microsoftonline.com/{tenantId}/v2.0',
        tenantId,
        expected: true,
      },
      {
        scenario: 'a key of the tenant itself',
        signingKeyIssuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
        tenantId,
        expected: true,
      },
      {
        scenario: 'a key of another tenant',
        signingKeyIssuer: `https://login.microsoftonline.com/${otherTenantId}/v2.0`,
        tenantId,
        expected: false,
      },
      {
        scenario: 'a key for every tenant of another host',
        signingKeyIssuer: 'https://login.example.com/{tenantid}/v2.0',
        tenantId,
        expected: false,
      },
      {
        scenario: 'a key without issuer',
        signingKeyIssuer: undefined,
        tenantId,
        expected: false,
      },
      {
        scenario: 'a key with an issuer that is not text',
        signingKeyIssuer: 1,
        tenantId,
        expected: false,
      },
      {
        scenario: 'a missing tenant id',
        signingKeyIssuer: 'https://login.microsoftonline.com/{tenantid}/v2.0',
        tenantId: undefined,
        expected: false,
      },
      {
        scenario: 'an empty tenant id',
        signingKeyIssuer: 'https://login.microsoftonline.com/{tenantid}/v2.0',
        tenantId: '',
        expected: false,
      },
      {
        scenario: 'a tenant id that is a replacement pattern',
        signingKeyIssuer: `https://login.microsoftonline.com/${otherTenantId}/v2.0`,
        tenantId: '$&',
        expected: false,
      },
    ])(
      'should return $expected for $scenario',
      ({ signingKeyIssuer, tenantId, expected }) => {
        // Act
        const result = isSigningKeyOfTenant({ signingKeyIssuer, tenantId });

        // Assert
        expect(result).toBe(expected);
      },
    );
  });

  describe('scopes of a token', () => {
    it.each([
      { scenario: 'only the required scope', scopes: 'User.read', expected: true },
      {
        scenario: 'the required scope after another scope',
        scopes: 'Files.read User.read',
        expected: true,
      },
      {
        scenario: 'the required scope before another scope',
        scopes: 'User.read Files.read',
        expected: true,
      },
      { scenario: 'another scope', scopes: 'Files.read', expected: false },
      {
        scenario: 'the required scope in other casing',
        scopes: 'user.read',
        expected: false,
      },
      {
        scenario: 'a scope that starts with the required scope',
        scopes: 'User.readWrite',
        expected: false,
      },
      {
        scenario: 'a scope that ends with the required scope',
        scopes: 'Other.User.read',
        expected: false,
      },
      { scenario: 'no scopes', scopes: '', expected: false },
      { scenario: 'missing scopes', scopes: undefined, expected: false },
      {
        scenario: 'scopes that are not text',
        scopes: ['User.read'],
        expected: false,
      },
    ])('should return $expected for $scenario', ({ scopes, expected }) => {
      // Act
      const result = hasRequiredScope({ scopes });

      // Assert
      expect(result).toBe(expected);
    });
  });
});
