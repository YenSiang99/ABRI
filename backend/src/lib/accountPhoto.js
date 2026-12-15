import { deleteObject } from "./documentStore.js";

// A member's own photo: the PERSON, where Business.logoKey is the company.
// It is shown to the member themself and on their ABRI card, so it is only
// ever reachable two ways: GET /auth/me/photo (their session) and
// GET /cards/:token/photo (a live card in someone's hand). There is no route
// by account id, on purpose.

// A version for the URL, so a replaced photo isn't served from a stale cache.
function photoVersion(account) {
  return account.photoUpdatedAt ? new Date(account.photoUpdatedAt).getTime().toString(36) : "1";
}

// Best effort: a file that can't be removed must not fail the save or the
// account deletion it belongs to.
async function dropPhotoFile(account) {
  if (account?.photoKey) {
    await deleteObject(account.photoKey).catch((err) => console.error("[photo] delete failed", err.message));
  }
}

export { photoVersion, dropPhotoFile };
