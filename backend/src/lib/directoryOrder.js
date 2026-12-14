import { Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";
import { COMPLETENESS_SQL, STRONG, GOOD } from "./profileCompleteness.js";

// 0 strong, 1 good, 2 basic: the completeness tier of the row being updated.
const TIER_SQL = Prisma.sql`(CASE WHEN (${COMPLETENESS_SQL}) >= ${STRONG} THEN 0 WHEN (${COMPLETENESS_SQL}) >= ${GOOD} THEN 1 ELSE 2 END)`;

// The directory's browse order: members first, then everyone else in an order
// that changes once a day.
//
// WHY ROTATE AT ALL. Sorted A–Z, the same two dozen businesses whose names
// start with "A" hold page one forever, and 145,000 seeded listings means page
// one is the only page most visitors see. A daily shuffle spreads that
// exposure without inventing a ranking nobody earned.
//
// WHY DAILY, NOT PER REQUEST. A fresh shuffle per request would reorder the
// list between page 1 and page 2, so paging would repeat some businesses and
// skip others. Seeded by the date, the order holds all day — every page of it
// consistent — and moves on tomorrow.
//
// THE BANDS, in order (14 Dec 2026: profile completeness added, see
// lib/profileCompleteness.js for the score and its tiers):
//   0–2  claimed or verified members (not L0), strong → good → basic. The
//        network the product sells stays first; a fuller member profile
//        comes before a thinner one.
//   3–8  everyone else, strong → good → basic, and within each tier names
//        starting with a Latin letter or digit before names in another
//        script (Chinese, Tamil, Arabic…), as agreed 27 Sep 2026: page one
//        opens on names most visitors can read.
// Within a band, a hash of id + date: the daily shuffle, so every complete
// listing gets its turn on page one rather than the same 24 holding it.
// Stored as one indexed integer (band * 2^24 + a 24-bit hash; 2^24 rather
// than the earlier 2^28 so nine bands still fit a 32-bit Int) so every page,
// the last one included, is an index read rather than a sort of the table.
//
// A change to a profile (a new logo, a description) moves it at the next
// daily refresh, not instantly. Fine for a browse order, and it is what the
// Profile page tells owners.
//
// NO CRON, the same as endorsementExpiry.js: the first browse of the day pays for
// the refresh (one UPDATE over the table, a second or two), and every other
// request that day finds it done. A row added or claimed since the refresh
// sits in the right band from tomorrow; until then a new row has no key and
// sorts last.
//
// Search and service-filter results don't use this — they have their own
// order (A–Z and evidence), which is what someone searching wants.

// The date in Malaysia, so the order turns over at midnight there.
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
}

let refreshedFor = null;
let refreshing = null;

async function ensureDirectoryOrder() {
  const day = today();
  if (refreshedFor === day) return;
  refreshing ??= prisma
    .$executeRaw`
      UPDATE "Business" SET "directoryKey" =
        (CASE
           WHEN "verificationLevel" <> 'L0' THEN ${TIER_SQL}
           ELSE 3 + ${TIER_SQL} * 2
                + (CASE WHEN substring(name from '[[:alpha:][:digit:]]') ~ '^[A-Za-z0-9]' THEN 0 ELSE 1 END)
         END) * 16777216
        + ('x' || substr(md5(id || ${day}), 1, 6))::bit(24)::int`
    .then(() => {
      refreshedFor = day;
    })
    .finally(() => {
      refreshing = null;
    });
  await refreshing;
}

export { ensureDirectoryOrder };
