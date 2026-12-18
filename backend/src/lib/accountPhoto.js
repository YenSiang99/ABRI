import { deleteObject } from "./documentStore.js";

// A member's own pictures: their PHOTO (the person, where Business.logoKey is
// the company) and the BANNER across the top of their name card. Both are
// shown to the member themself and on their ABRI card, so each is only ever
// reachable two ways: GET /auth/me/<kind> (their session) and
// GET /cards/:token/<kind> (a live card in someone's hand). There is no route
// by account id, on purpose.
//
// The app crops, positions and shrinks each one before sending (which also
// strips the location a phone writes into a photo), so the limits are far
// above a normal upload.
const ACCOUNT_IMAGES = {
  photo: { keyField: "photoKey", atField: "photoUpdatedAt", folder: "photos", minW: 64, minH: 64, maxBytes: 1024 * 1024 },
  banner: { keyField: "bannerKey", atField: "bannerUpdatedAt", folder: "banners", minW: 600, minH: 200, maxBytes: 2 * 1024 * 1024 },
};
const ACCOUNT_IMAGE_KINDS = Object.keys(ACCOUNT_IMAGES);

// A version for the URL, so a replaced picture isn't served from a stale cache.
function imageVersion(account, kind = "photo") {
  const at = account[ACCOUNT_IMAGES[kind].atField];
  return at ? new Date(at).getTime().toString(36) : "1";
}

// Best effort: a file that can't be removed must not fail the save or the
// account deletion it belongs to. Only the kinds given, or all of them.
async function dropAccountImages(account, kinds = ACCOUNT_IMAGE_KINDS) {
  for (const kind of kinds) {
    const key = account?.[ACCOUNT_IMAGES[kind].keyField];
    if (key) await deleteObject(key).catch((err) => console.error(`[${kind}] delete failed`, err.message));
  }
}

export { ACCOUNT_IMAGES, ACCOUNT_IMAGE_KINDS, imageVersion, dropAccountImages };
