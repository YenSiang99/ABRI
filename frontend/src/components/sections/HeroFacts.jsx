import { useEffect, useState } from "react";
import { BadgeCheck, Building2, Store, Users } from "lucide-react";

import { fetchPublicStats } from "@/lib/api/businesses";
import { cn } from "@/lib/utils";

// Malaysia's MSME count, a fixed national figure (from the homepage draft),
// not something ABRI measures.
const MALAYSIA_MSMES = 1069831;

const format = (n) => n.toLocaleString("en-MY");

// Rounded DOWN to the thousand and given a "+", so the figure is never more
// than the directory holds and doesn't read as falsely precise.
const roundedDown = (n) => `${format(Math.floor(n / 1000) * 1000)}+`;

// The still row under the hero search, in the place and manner of blinq.me's
// trust row ("4.9 across 200K+ reviews · Users at 93% of the Fortune 500 …"):
// four short facts, each with an icon, sitting still.
//
// It replaced a moving row of every industry with ABRI's numbers mixed in.
// Industries are browsed in the directory; this row's job is to say why the
// network is worth joining. The verified and endorsement counts are left out
// while they're small enough to read as a reason not to.
function HeroFacts({ className }) {
  const [listed, setListed] = useState(null);

  useEffect(() => {
    fetchPublicStats()
      .then((stats) => typeof stats?.listedBusinesses === "number" && setListed(stats.listedBusinesses))
      .catch(() => {});
  }, []);

  const facts = [
    listed !== null && { icon: Building2, value: roundedDown(listed), label: "Malaysian businesses listed" },
    { icon: Users, value: format(MALAYSIA_MSMES), label: "MSMEs in Malaysia" },
    { icon: BadgeCheck, label: "Every business checked by our team" },
    { icon: Store, label: "Free to claim your business" },
  ].filter(Boolean);

  return (
    <ul
      className={cn(
        "m-0 flex list-none flex-wrap items-center justify-center gap-x-6 gap-y-2 p-0 text-[12.5px] text-grey-600 min-[480px]:gap-x-[calc(var(--hr,16px)*2.25)] min-[480px]:text-[length:max(13px,calc(var(--hr,16px)*1.05))] dark:text-muted-foreground",
        className,
      )}
    >
      {facts.map(({ icon: Icon, value, label }) => (
        <li key={label} className="inline-flex items-center gap-2 whitespace-nowrap">
          <Icon className="size-4 flex-none text-yellow-hi" aria-hidden />
          <span>
            {value && <b className="font-display font-bold text-ink dark:text-foreground">{value} </b>}
            {label}
          </span>
        </li>
      ))}
    </ul>
  );
}

export { HeroFacts };
