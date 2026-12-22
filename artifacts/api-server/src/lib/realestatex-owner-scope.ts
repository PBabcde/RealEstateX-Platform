export function propertyOwnerIdsForTenant(
  tenantOwnerIds: readonly string[],
  tenantId: string,
  defaultTenantId: string,
): string[] {
  const ownerIds = [...new Set(tenantOwnerIds)];
  if (tenantId === defaultTenantId) ownerIds.push("admin-access");
  return ownerIds;
}
