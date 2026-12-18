import { useEffect, useState } from "react";

import sevenEleven from "@/assets/logos/7-eleven.svg";
import speedmart from "@/assets/logos/99-speedmart.png";
import cimb from "@/assets/logos/cimb.svg";
import familymart from "@/assets/logos/familymart.svg";
import maxis from "@/assets/logos/maxis.svg";
import maybank from "@/assets/logos/maybank.svg";
import oldtown from "@/assets/logos/oldtown.png";
import petronas from "@/assets/logos/petronas.png";
import publicBank from "@/assets/logos/public-bank.svg";
import starbucks from "@/assets/logos/starbucks.svg";
import tealive from "@/assets/logos/tealive.svg";
import zus from "@/assets/logos/zus-coffee.png";
import { fetchPublicStats } from "@/lib/api/businesses";

// The logo band between the hero and Why ABRI, after blinq.me's: one line
// with a real number, then a row of square tiles in two staggered heights
// that drifts sideways for ever and sits on the top edge of the next section.
//
// LOGOS (13 Dec 2026, owner's call): well-known chains that ARE in the
// directory (each has listings in the scraped data), so the line above stays
// true: they are listed on ABRI. They are not members and haven't agreed to
// appear; the logos are there to judge the design and are due to be
// replaced with members who have agreed, before launch. Files come from
// Wikipedia / Wikimedia Commons (src/assets/logos). Shown in their own
// colours, with no hover effect (owner's call, 13 Dec 2026).

const LOGOS = [
  { name: "Petronas", src: petronas, h: "h-14" },
  { name: "Maybank", src: maybank, h: "h-7" },
  { name: "Tealive", src: tealive, h: "h-7" },
  { name: "99 Speedmart", src: speedmart, h: "h-6" },
  { name: "Public Bank", src: publicBank, h: "h-12" },
  { name: "ZUS Coffee", src: zus, h: "h-14" },
  { name: "CIMB", src: cimb, h: "h-6" },
  { name: "7-Eleven", src: sevenEleven, h: "h-14" },
  { name: "OldTown White Coffee", src: oldtown, h: "h-14" },
  { name: "Maxis", src: maxis, h: "h-8" },
  { name: "FamilyMart", src: familymart, h: "h-6" },
  { name: "Starbucks", src: starbucks, h: "h-14" },
];

const roundedDown = (n) => `${(Math.floor(n / 1000) * 1000).toLocaleString("en-MY")}+`;

function Tile({ logo, tall }) {
  return (
    <li
      className={
        "grid w-[150px] flex-none place-items-center rounded-t-[16px] border border-b-0 border-grey-200 bg-[#f4f1ea] px-5 dark:border-border dark:bg-card " +
        (tall ? "h-[136px] pb-8" : "h-[100px]")
      }
    >
      <img
        src={logo.src}
        alt={logo.name}
        loading="lazy"
        className={`${logo.h} w-auto max-w-full object-contain`}
      />
    </li>
  );
}

function LogoStrip() {
  const [listed, setListed] = useState(null);

  useEffect(() => {
    fetchPublicStats()
      .then((stats) => typeof stats?.listedBusinesses === "number" && setListed(stats.listedBusinesses))
      .catch(() => {});
  }, []);

  return (
    <section aria-label="Businesses on ABRI" className="-mt-7 bg-background pt-[44px] pb-16 min-[721px]:-mt-12 min-[721px]:pt-16 lg:pb-24">
      <p className="mx-auto max-w-[460px] px-5 text-center font-display text-[22px] leading-[1.25] font-bold tracking-[-0.02em] text-ink lg:text-[26px] dark:text-foreground">
        {listed !== null ? `${roundedDown(listed)} Malaysian businesses` : "Malaysian businesses"}
        <br />
        are listed on ABRI
      </p>

      {/* Three copies of the row (an even number of logos, so the tall/short
          pattern carries across copies); the track moves by one copy's
          width, so the loop has no seam, and three copies still fill very
          wide screens. Paused for reduced motion. */}
      <div className="mt-10 overflow-hidden lg:mt-14" aria-hidden>
        <ul className="m-0 flex w-max list-none items-end p-0 motion-safe:animate-[abri-marquee_110s_linear_infinite]">
          {[...LOGOS, ...LOGOS, ...LOGOS].map((logo, i) => (
            <Tile key={i} logo={logo} tall={i % 2 === 1} />
          ))}
        </ul>
      </div>
    </section>
  );
}

export { LogoStrip };
