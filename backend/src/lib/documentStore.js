import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where uploaded documents' bytes live. Two drivers behind one interface:
//
//   S3    when S3_BUCKET is set: dev.abri.asia and abri.asia. A PRIVATE bucket
//         in ap-southeast-5; nothing in it is ever linked to directly. Files
//         reach a browser only through an admin route that streams them.
//         Credentials come from the EC2 instance role, so no keys sit in the
//         env files. S3_PREFIX ("dev" / "prod") keeps the two environments
//         apart in one bucket.
//   DISK  otherwise: local development and the test suites, under
//         backend/.uploads/ (gitignored). Refused in production, where the
//         8 GB disk is already the thing that breaks deploys.
//
// Keys are built by the caller from ids only, never from a filename a member
// typed, so nothing a user sends can choose where a file lands.

const here = path.dirname(fileURLToPath(import.meta.url));
const DISK_ROOT = path.resolve(here, "..", "..", ".uploads");

const bucket = process.env.S3_BUCKET || null;
const prefix = (process.env.S3_PREFIX || "").replace(/^\/+|\/+$/g, "");

let s3Promise = null;
function s3() {
  // Imported lazily: the SDK is only loaded by a process that has a bucket.
  s3Promise ??= import("@aws-sdk/client-s3").then((sdk) => ({
    sdk,
    client: new sdk.S3Client({ region: process.env.S3_REGION || "ap-southeast-5" }),
  }));
  return s3Promise;
}

function fullKey(key) {
  return prefix ? `${prefix}/${key}` : key;
}

function diskPath(key) {
  const p = path.resolve(DISK_ROOT, key);
  // Belt and braces: keys are ids, but a key that escapes the root is a bug.
  if (!p.startsWith(DISK_ROOT + path.sep)) throw new Error(`Bad document key: ${key}`);
  return p;
}

// False in production with no bucket: the routes answer 503 rather than
// writing documents onto the server's disk.
function documentStoreReady() {
  return Boolean(bucket) || process.env.NODE_ENV !== "production";
}

async function putObject(key, buffer, contentType) {
  if (bucket) {
    const { sdk, client } = await s3();
    await client.send(
      new sdk.PutObjectCommand({
        Bucket: bucket,
        Key: fullKey(key),
        Body: buffer,
        ContentType: contentType,
        ServerSideEncryption: "AES256",
      }),
    );
    return;
  }
  const p = diskPath(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, buffer);
}

// A readable stream of the file's bytes.
async function getObjectStream(key) {
  if (bucket) {
    const { sdk, client } = await s3();
    const out = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: fullKey(key) }));
    return out.Body;
  }
  // Checked first so a missing file fails here, where the caller can still
  // answer 404, rather than mid-response once the stream has started.
  const p = diskPath(key);
  await stat(p);
  return createReadStream(p);
}

async function deleteObject(key) {
  if (bucket) {
    const { sdk, client } = await s3();
    await client.send(new sdk.DeleteObjectCommand({ Bucket: bucket, Key: fullKey(key) }));
    return;
  }
  const { rm } = await import("node:fs/promises");
  await rm(diskPath(key), { force: true });
}

export { documentStoreReady, putObject, getObjectStream, deleteObject };
