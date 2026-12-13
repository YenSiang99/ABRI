import { HomeHero } from "@/components/sections/HomeHero";
import { LogoStrip } from "@/components/sections/LogoStrip";
import { WhyAbri } from "@/components/sections/WhyAbri";
import { OpportunityGallery } from "@/components/sections/OpportunityGallery";
import { HomePricing } from "@/components/sections/HomePricing";
import { HomeCta } from "@/components/sections/HomeCta";

// "ABRI Website – Light BG" (R1, Dec 2026) in the landing palette: rounded
// panels stacked on black, each overlapping the one before. The black behind
// them is what shows at the corners, under the nav bar and above the footer.
// The partners chose (13 Dec 2026) the colour-card carousel for Why ABRI
// and the gallery for the Opportunity hub. The versions they passed over
// (HowItWorks, HomeOpportunities) and the older homepage's sections are
// kept in components/sections/.
function Landing() {
  return (
    <div className="overflow-x-clip bg-black">
      <HomeHero />
      <LogoStrip />
      <WhyAbri />
      <OpportunityGallery />
      <HomePricing />
      <HomeCta />
    </div>
  );
}

export { Landing };
