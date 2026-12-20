// The route that streams a business's logo, or null. Versioned by when the
// logo last changed, so a replaced one isn't served from a stale cache.
function logoUrlFor(business) {
  if (!business?.logoKey || !business.id) return null;
  const v = business.logoCheckedAt ? new Date(business.logoCheckedAt).getTime().toString(36) : "1";
  return `/businesses/${encodeURIComponent(business.id)}/logo?v=${v}`;
}

// A small business summary (the selects in connections, portfolio and
// endorsements) with its storage fields swapped for the public logo URL, so
// lists of requests can show who they're from at a glance. The storage key
// itself never leaves the server.
function withLogoUrl(business) {
  if (!business) return business ?? null;
  const { logoKey: _key, logoCheckedAt: _checked, ...rest } = business;
  const logoUrl = logoUrlFor(business);
  return logoUrl ? { ...rest, logoUrl } : rest;
}

// Fields to add to a Prisma business select so withLogoUrl has what it needs.
const LOGO_SELECT = { logoKey: true, logoCheckedAt: true };

export { logoUrlFor, withLogoUrl, LOGO_SELECT };
