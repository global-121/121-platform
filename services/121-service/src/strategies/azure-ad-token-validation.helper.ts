const REQUIRED_SCOPE = 'User.read';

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
    `https://login.microsoftonline.com/${tenantId}/v2.0`,
    `https://sts.windows.net/${tenantId}/`,
  ];

  return issuersOfTenant.includes(issuer);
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
