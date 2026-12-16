const REQUIRED_SCOPE = 'User.read';
const TENANT_ID_PLACEHOLDER = /\{tenantid\}/i;

export function isIssuedByTenantOfToken({
  issuer,
  tenantId,
}: {
  readonly issuer: unknown;
  readonly tenantId: unknown;
}): boolean {
  if (typeof issuer !== 'string' || typeof tenantId !== 'string' || !tenantId) {
    return false;
  }

  const issuersOfTenant = [
    getVersion2IssuerOfTenant({ tenantId }),
    `https://sts.windows.net/${tenantId}/`,
  ];

  return issuersOfTenant.includes(issuer);
}

// Entra publishes per signing key which issuer may use it: one tenant, or any tenant via a placeholder.
export function isSigningKeyOfTenant({
  signingKeyIssuer,
  tenantId,
}: {
  readonly signingKeyIssuer: unknown;
  readonly tenantId: unknown;
}): boolean {
  if (
    typeof signingKeyIssuer !== 'string' ||
    typeof tenantId !== 'string' ||
    !tenantId
  ) {
    return false;
  }

  const issuerAllowedToUseSigningKey = signingKeyIssuer.replace(
    TENANT_ID_PLACEHOLDER,
    () => tenantId,
  );

  return issuerAllowedToUseSigningKey === getVersion2IssuerOfTenant({ tenantId });
}

export function hasRequiredScope({
  scopes,
}: {
  readonly scopes: unknown;
}): boolean {
  if (typeof scopes !== 'string') {
    return false;
  }

  return scopes.split(' ').includes(REQUIRED_SCOPE);
}

function getVersion2IssuerOfTenant({
  tenantId,
}: {
  readonly tenantId: string;
}): string {
  return `https://login.microsoftonline.com/${tenantId}/v2.0`;
}
