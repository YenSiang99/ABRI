import { photoVersion } from "./accountPhoto.js";

// Never send passwordHash (or the photo's storage key) to the client — every
// route that returns an account should go through this rather than spreading
// the raw row.
function serializeAccount(account) {
  const { passwordHash, photoKey, photoUpdatedAt, ...safe } = account;
  return { ...safe, photoUrl: photoKey ? `/auth/me/photo?v=${photoVersion(account)}` : null };
}

export { serializeAccount };
