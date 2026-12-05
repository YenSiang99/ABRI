import { Link } from "react-router-dom";

import { Sparkles } from "lucide-react";

import { MembershipTierComparison } from "@/components/sections/MembershipTierComparison";
import { CONTAINER, H2, LEAD } from "@/components/sections/marketing";

function Pricing() {
  return (
    <section
      id="pricing"
      className="border-t border-grey-200 bg-white pt-12 pb-12 max-sm:pt-10 md:pt-14 md:pb-[60px] dark:border-border dark:bg-card"
    >
      <div className={CONTAINER}>
        <div className="mb-9 text-center">
          <h2 className={H2}>
            Pricing
          </h2>
          <p className={LEAD}>
            Free to join. Paid plans are yearly, in RM.
          </p>
        </div>

        <MembershipTierComparison />

        <div className="mx-auto mt-10 flex max-w-[750px] gap-3.5 rounded-[6px] bg-[#1F2937] px-[18px] py-[19px] text-[15px] leading-[1.7] text-[#D1D5DB] sm:px-6 dark:border dark:border-border dark:bg-muted">
          <Sparkles className="mt-1 size-5 flex-none text-yellow" aria-hidden />
          <div>
          <b className="block text-[16px] font-semibold text-white">Founding members</b>
          Join before launch: Pro free until the founding period ends.{" "}
          <Link to="/register" className="font-semibold text-yellow hover:underline">
            Claim your business →
          </Link>
          </div>
        </div>

      </div>
    </section>
  );
}

export { Pricing };