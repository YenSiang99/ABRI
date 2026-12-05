import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

import worldMap from "@/assets/home/world-map.png";
import { BTN_DARK, BTN_LG, CONTAINER, H2 } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// The closing card from Homepage v6: a rounded gold panel inside the page
// width, the dotted world map faded in behind it.
function FinalCta() {
  return (
    <section id="claim" className={cn(CONTAINER, "py-16 md:py-24")}>
      <div className="relative flex flex-wrap items-center justify-between gap-7 overflow-hidden rounded-[32px] bg-yellow px-6 py-11 text-ink sm:rounded-[40px] sm:px-14 sm:py-16">
        <img
          src={worldMap}
          alt=""
          aria-hidden
          className="pointer-events-none absolute top-1/2 -right-10 hidden w-[460px] max-w-none -translate-y-1/2 opacity-30 lg:block"
        />
        <div className="relative max-w-[620px]">
          <h2 className={cn(H2, "text-ink dark:text-ink")}>Claim your business on ABRI.</h2>
        </div>
        <Link to="/register" className={cn(BTN_DARK, BTN_LG, "relative dark:bg-ink dark:text-white dark:hover:bg-black")}>
          Join ABRI free
          <ArrowUpRight className="size-[18px]" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

export { FinalCta };
