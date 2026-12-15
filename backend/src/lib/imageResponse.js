import { getObjectStream } from "./documentStore.js";
import { LOGO_CONTENT_TYPES } from "./logoImage.js";

// Streams a stored image (a business logo or a member's photo) to the
// browser. The bucket is private (lib/documentStore.js), so the bytes come
// through the API. `key` must be read from a row, never from the request.
// A missing key, type or file is a 404.
async function sendStoredImage(res, key, cacheControl) {
  const type = LOGO_CONTENT_TYPES[key?.split(".").pop()];
  if (!type) return res.status(404).end();

  let stream;
  try {
    stream = await getObjectStream(key);
  } catch {
    return res.status(404).end();
  }
  res.set({
    "Content-Type": type,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

export { sendStoredImage };
