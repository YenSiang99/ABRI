import { imageVersion } from "./accountPhoto.js";

// Account columns that never leave the server: the sign-in secrets and the
// counters around them.
function withoutSecrets({
  passwordHash,
  failedLogins,
  lockedUntil,
  mfaSecret,
  mfaEnabledAt,
  mfaLastStep,
  mfaRecoveryHashes,
  mfaFailures,
  mfaLockedUntil,
  ...rest
}) {
  return rest;
}

// Every route that returns an account should go through this rather than
// spreading the raw row; it also drops a picture's storage key.
function serializeAccount(account) {
  const { photoKey, photoUpdatedAt, bannerKey, bannerUpdatedAt, googleSub, facebookSub, ...safe } =
    withoutSecrets(account);
  return {
    ...safe,
    // Whether they can sign in with each; the ids themselves stay here.
    google: Boolean(googleSub),
    facebook: Boolean(facebookSub),
    photoUrl: photoKey ? `/auth/me/photo?v=${imageVersion(account, "photo")}` : null,
    bannerUrl: bannerKey ? `/auth/me/banner?v=${imageVersion(account, "banner")}` : null,
  };
}

export { serializeAccount, withoutSecrets };
