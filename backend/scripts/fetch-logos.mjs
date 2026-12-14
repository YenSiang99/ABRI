// Fetch each listed business's logo from its OWN website and store it in the
// document store: S3 when S3_BUCKET is set (dev.abri.asia, abri.asia), else
// backend/.uploads locally.
//
//   node scripts/fetch-logos.mjs                  # every host not tried yet
//   node scripts/fetch-logos.mjs --limit 500      # the 500 most-shared hosts first
//   node scripts/fetch-logos.mjs --refresh        # retry hosts already tried
//   node scripts/fetch-logos.mjs --dry-run        # fetch and report, write nothing
//   node scripts/fetch-logos.mjs --google-first   # faster for the long tail (see logoForHost)
//
// RUN IT WITH UV_THREADPOOL_SIZE=128. Node resolves hostnames on a pool of 4
// threads by default, and a dead domain with a slow nameserver holds one for
// up to ~30s, which no fetch timeout can cancel. With thousands of dead
// domains in the long tail, 4 threads stall the whole run at ~0% CPU (30
// hosts: 15 minutes at the default, 11 seconds at 128):
//   UV_THREADPOOL_SIZE=128 node scripts/fetch-logos.mjs --google-first --concurrency 96
//
// On the server, run it inside the backend container, which has the bucket
// and the instance role (see the dev-server notes):
//   sudo docker exec -w /app abri-backend-dev node scripts/fetch-logos.mjs
//
// WHERE A LOGO COMES FROM, and why not an image search: a search returns
// whatever ranks for the name, often a photo, a competitor or a different
// company with the same name. The business's own site declares its icon in
// <link rel="apple-touch-icon"> or <link rel="icon">, and that is the mark it
// chose for itself. No icon on the site means initials, not a guess.
//
// OWNERS WIN. A claimed business can upload its own logo or remove this one
// (POST / DELETE /businesses/me/logo). Those rows carry logoSource "owner" or
// "owner-removed", and this script never touches them, --refresh included.
//
// ONE FILE PER HOST. Chains share a website across branches (7eleven.com.my
// is on over 100 listings), so each host is fetched once and its file is
// linked to every listing on it.
//
// TWO GUARDS AGAINST THE WRONG LOGO:
//   - link hubs, shorteners, marketplaces, maps and chat links (linktr.ee,
//     wa.me, bit.ly, mudah.my, google.com…) are skipped. They aren't the
//     business's site, and every listing using them would get the same icon.
//   - a host used by more than one business name (a mall's site, a
//     franchisor's) is applied only to the names that match the host.
// Then a branch with no website gets its chain's logo only when its name
// matches the host that logo came from.

import { createHash } from "node:crypto";
import { prisma } from "../src/prisma.js";
import { putObject } from "../src/lib/documentStore.js";
import { inspectImage } from "../src/lib/logoImage.js";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback;
};
const DRY = flag("dry-run");
const REFRESH = flag("refresh");
const LIMIT = opt("limit", Infinity);
const CONCURRENCY = opt("concurrency", 16);
const VERBOSE = flag("verbose");
const GOOGLE_FIRST = flag("google-first");

const UA = "Mozilla/5.0 (compatible; LogoFetcher/1.0)";
const PAGE_TIMEOUT = 6_000;
const PAGE_MAX = 1_500_000;
const IMAGE_MAX = 1_000_000;
const MIN_SIZE = 32;

// Not a business's own site. Matched on the host and every parent domain.
const SKIP_HOSTS = new Set([
  "linktr.ee", "wasap.my", "wassap.my", "wa.me", "wa.link", "api.whatsapp.com", "whatsapp.com", "t.me",
  "mudah.my", "g.co", "g.page", "goo.gl", "bit.ly", "tinyurl.com", "shp.ee", "share.google", "beacons.ai",
  "google.com", "sites.google.com", "maps.app.goo.gl", "forms.gle", "waze.com", "linkin.bio", "lnk.bio",
  "facebook.com", "fb.com", "fb.me", "m.facebook.com", "instagram.com", "tiktok.com", "youtube.com",
  "youtu.be", "twitter.com", "x.com", "linkedin.com", "xiaohongshu.com", "xhslink.com",
  "foodpanda.my", "grab.com", "shopee.com.my", "lazada.com.my", "carousell.com.my", "taplink.cc",
  "location-data-api.singleinterface.com", "singleinterface.com", "wix.com", "wixsite.com",
  "blogspot.com", "wordpress.com", "business.site", "square.site", "linkr.bio", "msha.ke", "heyzine.com",
  "canva.site", "my.canva.site", "bio.site", "allmylinks.com", "solo.to", "carrd.co", "tap.bio",
  "booking.com", "agoda.com", "airbnb.com", "tripadvisor.com", "tripadvisor.com.my", "yelp.com",
  "emall.coway.com.my", "hotels.com", "expedia.com", "trip.com", "klook.com",
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "m.me", "messenger.com", "page.link",
  "fresha.com", "easyeat.ai", "letsumai.com", "feedme.cc", "parkopedia.com", "carlist.my", "panpages.my",
  "setmore.com", "calendly.com", "shopify.com", "myshopify.com", "linktree.com", "qr.page", "flipsnack.com",
]);

function hostOf(website) {
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function skipped(host) {
  if (!host || !host.includes(".")) return true;
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    if (SKIP_HOSTS.has(parts.slice(i).join("."))) return true;
  }
  return false;
}

const compact = (s) => s.toLowerCase().replace(/\b(sdn\.?\s*bhd\.?|berhad|bhd|plt|enterprise)\b/g, "").replace(/[^a-z0-9]/g, "");

// Does this business name belong to this host? "7-Eleven" ~ 7eleven.com.my,
// "Watsons" ~ watsons.com.my, "OldTown White Coffee" ~ oldtown.com.my.
function nameMatchesHost(name, host) {
  const label = compact(host.split(".")[0]);
  const n = compact(name);
  if (label.length < 3 || n.length < 3) return false;
  return n.includes(label) || label.includes(n);
}

async function fetchLimited(url, max, accept) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(PAGE_TIMEOUT),
    headers: { "User-Agent": UA, Accept: accept },
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > max) throw new Error("too large");
    chunks.push(chunk);
  }
  return { url: res.url || url, buffer: Buffer.concat(chunks) };
}

// The icons a page declares, best first.
function iconCandidates(html, pageUrl) {
  const found = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
    const rel = (attr("rel") ?? "").toLowerCase();
    const href = attr("href");
    if (!href || href.startsWith("data:")) continue;
    let score;
    if (rel.includes("apple-touch-icon")) score = 3;
    else if (/\bicon\b/.test(rel) && !rel.includes("mask-icon")) score = 1;
    else continue;
    if (/\.svg(\?|$)/i.test(href) || (attr("type") ?? "").includes("svg")) continue; // SVG can carry script
    const size = Math.max(0, ...(attr("sizes") ?? "").split(/\s+/).map((s) => Number(s.split("x")[0]) || 0));
    try {
      found.push({ url: new URL(href, pageUrl).href, score: score * 1000 + size });
    } catch {}
  }
  const meta = html.match(/<meta\b[^>]*name\s*=\s*["']msapplication-TileImage["'][^>]*>/i)?.[0];
  const tile = meta?.match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
  if (tile) {
    try {
      found.push({ url: new URL(tile, pageUrl).href, score: 2000 });
    } catch {}
  }
  found.sort((a, b) => b.score - a.score);
  const origin = new URL(pageUrl).origin;
  const urls = [...new Set(found.map((f) => f.url))];
  return [...urls, `${origin}/apple-touch-icon.png`, `${origin}/favicon.ico`].filter((u, i, a) => a.indexOf(u) === i);
}

async function logoForHost(host) {
  // --google-first: for the long tail of single-listing sites, where the
  // crawl below spends 15–40s a host on slow homepages. Google's favicon
  // service answers in well under a second and holds the same icons; the
  // site itself is crawled only when Google has nothing usable.
  if (GOOGLE_FIRST) {
    const quick = await googleFavicon(host, "not on Google");
    if (quick.buffer) return quick;
  }
  let page;
  for (const base of [`https://${host}/`, `https://www.${host}/`, `http://${host}/`]) {
    try {
      page = await fetchLimited(base, PAGE_MAX, "text/html");
      break;
    } catch (err) {
      // A host that doesn't answer at all won't answer on www. or http://
      // either, and each try costs the full timeout. Fast failures (a bad
      // certificate, no bare-domain DNS record) still try the next form.
      if (err?.name === "TimeoutError") break;
    }
  }
  if (!page) return googleFavicon(host, "site unreachable");

  const html = page.buffer.toString("utf8");
  for (const url of iconCandidates(html, page.url).slice(0, 6)) {
    try {
      const { buffer } = await fetchLimited(url, IMAGE_MAX, "image/*");
      const info = inspectImage(buffer);
      if (info && Math.min(info.w, info.h) >= MIN_SIZE) return { buffer, ext: info.ext, source: url, size: info.w };
    } catch {}
  }
  return googleFavicon(host, "no usable icon");
}

// Fallback when the site can't be read (many block automated requests, which
// this script doesn't try to get around) or declares no usable icon: Google's
// public favicon service, which serves the icon it has already indexed for
// the host. Held to a higher bar than the site's own icon, because a missing
// one comes back as a small generic globe.
async function googleFavicon(host, reason) {
  const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
  try {
    const { buffer } = await fetchLimited(url, IMAGE_MAX, "image/*");
    const info = inspectImage(buffer);
    if (info && Math.min(info.w, info.h) >= 48) return { buffer, ext: info.ext, source: url, size: info.w };
  } catch {}
  return { error: reason };
}

// The API rewrites listing rows when it starts (lib/directoryOrder.js), so a
// restart mid-run can deadlock against these updates. Postgres aborts one
// side, and retrying it is safe: every write here is idempotent.
async function retrying(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const deadlock = /40P01|deadlock/i.test(String(err?.message)) || err?.code === "P2034";
      if (!deadlock || attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
}

async function pool(items, size, worker) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await worker(items[next++]);
    }),
  );
}

// An owner who uploaded or removed their logo has decided; never overwrite it.
// Spelled as an OR because NOT on a NULL column would drop the nulls too.
const NOT_OWNER_SET = { OR: [{ logoSource: null }, { NOT: { logoSource: { startsWith: "owner" } } }] };

// ── Group listings by host ─────────────────────────────────────────────────
const rows = await prisma.business.findMany({
  where: { website: { not: null }, ...NOT_OWNER_SET, ...(REFRESH ? {} : { logoCheckedAt: null }) },
  select: { id: true, name: true, website: true },
});
const byHost = new Map();
for (const r of rows) {
  const host = hostOf(r.website);
  if (skipped(host)) continue;
  if (!byHost.has(host)) byHost.set(host, []);
  byHost.get(host).push(r);
}
const hosts = [...byHost.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, LIMIT);
console.log(`${rows.length} listings with a website · ${byHost.size} usable hosts · fetching ${hosts.length}${DRY ? " (dry run)" : ""}`);

const stats = { found: 0, missed: 0, listings: 0 };
let done = 0;
await pool(hosts, CONCURRENCY, async ([host, listings]) => {
  const result = await logoForHost(host);
  done++;
  if (VERBOSE) console.log(`  ${host} (${listings.length}): ${result.error ?? `${result.ext} ${result.size}px ${result.source}`}`);
  const names = new Set(listings.map((l) => compact(l.name)));
  const targets = names.size > 1 ? listings.filter((l) => nameMatchesHost(l.name, host)) : listings;
  const now = new Date();

  if (result.error || targets.length === 0) {
    stats.missed++;
    if (!DRY) {
      await retrying(() => prisma.business.updateMany({ where: { id: { in: listings.map((l) => l.id) } }, data: { logoCheckedAt: now } }));
    }
  } else {
    stats.found++;
    stats.listings += targets.length;
    const key = `logos/${createHash("sha1").update(host).digest("hex").slice(0, 20)}.${result.ext}`;
    if (!DRY) {
      await putObject(key, result.buffer, `image/${result.ext === "jpg" ? "jpeg" : result.ext}`);
      await retrying(() => prisma.business.updateMany({
        where: { id: { in: targets.map((l) => l.id) } },
        data: { logoKey: key, logoSource: result.source, logoCheckedAt: now },
      }));
      const rest = listings.filter((l) => !targets.includes(l));
      if (rest.length) await retrying(() => prisma.business.updateMany({ where: { id: { in: rest.map((l) => l.id) } }, data: { logoCheckedAt: now } }));
    }
  }
  if (done % 100 === 0 || done === hosts.length) {
    console.log(`  ${done}/${hosts.length} hosts · ${stats.found} logos · ${stats.listings} listings`);
  }
});

// ── Chain branches without a website ───────────────────────────────────────
// Each logo'd name, with the host its logo came from. A name whose listings
// carry two different logos is ambiguous and left alone.
let chainListings = 0;
if (!DRY) {
  const withLogo = await prisma.business.findMany({
    where: { logoKey: { not: null } },
    select: { name: true, logoKey: true, logoSource: true, website: true },
  });
  const chain = new Map();
  for (const b of withLogo) {
    const n = compact(b.name);
    const prev = chain.get(n);
    if (prev === undefined) chain.set(n, b);
    else if (prev && prev.logoKey !== b.logoKey) chain.set(n, null);
  }
  const bare = await prisma.business.findMany({ where: { logoKey: null, ...NOT_OWNER_SET }, select: { id: true, name: true } });
  const assign = new Map();
  for (const b of bare) {
    const match = chain.get(compact(b.name));
    if (!match) continue;
    const host = hostOf(match.website);
    if (!host || !nameMatchesHost(b.name, host)) continue;
    if (!assign.has(match.logoKey)) assign.set(match.logoKey, { source: match.logoSource, ids: [] });
    assign.get(match.logoKey).ids.push(b.id);
  }
  for (const [logoKey, { source, ids }] of assign) {
    await retrying(() => prisma.business.updateMany({ where: { id: { in: ids } }, data: { logoKey, logoSource: source, logoCheckedAt: new Date() } }));
    chainListings += ids.length;
  }
}

const total = await prisma.business.count({ where: { logoKey: { not: null } } });
console.log(`\nDone. ${stats.found} hosts gave a logo, ${stats.missed} didn't.`);
console.log(`${stats.listings} listings from their own site, ${chainListings} chain branches by name. ${total} listings now have a logo.`);
await prisma.$disconnect();
