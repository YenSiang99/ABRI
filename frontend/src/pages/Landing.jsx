import { HomeHero } from "@/components/sections/HomeHero";
import { WhyAbri } from "@/components/sections/WhyAbri";
import { HomeOpportunities } from "@/components/sections/HomeOpportunities";
import { HomePricing } from "@/components/sections/HomePricing";
import { HomeCta } from "@/components/sections/HomeCta";

// "ABRI Website – Light BG" (R1, Dec 2026) in the landing palette: rounded
// panels stacked on black, each overlapping the one before. The black behind
// them is what shows at the corners, under the nav bar and above the footer.
// The previous homepage's sections (Hero, HowItWorks, OpportunityHub,
// Pricing, FinalCta) are kept in components/sections/.
function Landing() {
  return (
    <div className="overflow-x-clip bg-black">
      <HomeHero />
      <WhyAbri />
      <HomeOpportunities />
      <HomePricing />
      <HomeCta />
    </div>
  );
}

export { Landing };
