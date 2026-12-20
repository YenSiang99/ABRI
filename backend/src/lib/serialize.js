import { imageVersion } from "./accountPhoto.js";

// Never send passwordHash (or a picture's storage key) to the client — every
// route that returns an account should go through this rather than spreading
// the raw row.
function serializeAccount(account) {
  const { passwordHash, photoKey, photoUpdatedAt, bannerKey, bannerUpdatedAt, googleSub, ...safe } = account;
  return {
    ...safe,
    // Whether they can sign in with Google; the id itself stays here.
    google: Boolean(googleSub),
    photoUrl: photoKey ? `/auth/me/photo?v=${imageVersion(account, "photo")}` : null,
    bannerUrl: bannerKey ? `/auth/me/banner?v=${imageVersion(account, "banner")}` : null,
  };
}

export { serializeAccount };
