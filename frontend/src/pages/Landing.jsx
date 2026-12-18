import { HomeHero } from "@/components/sections/HomeHero";
import { LogoStrip } from "@/components/sections/LogoStrip";
import { WhyAbri } from "@/components/sections/WhyAbri";
import { OpportunityGallery } from "@/components/sections/OpportunityGallery";
import { JoinSteps } from "@/components/sections/JoinSteps";
import { HomePricing } from "@/components/sections/HomePricing";
import { HomeCta } from "@/components/sections/HomeCta";

// "ABRI Website – Light BG" (R1, Dec 2026) in the landing palette: rounded
// panels stacked on black, each overlapping the one before. The black behind
// them is what shows at the corners, under the nav bar and above the footer.
// The partners chose (13 Dec 2026) the colour-card carousel for Why ABRI
// and the gallery for the Opportunity hub. The versions they passed over
// (HowItWorks, HomeOpportunities) and the older homepage's sections are
// kept in components/sections/. "Your business may already be here"
// (JoinSteps) came from the Homepage v11 design on 19 Dec 2026, between the
// Opportunity hub and pricing, where v11 has it.
function Landing() {
  return (
    <div className="overflow-x-clip bg-black">
      <HomeHero />
      <LogoStrip />
      <WhyAbri />
      <OpportunityGallery />
      <JoinSteps />
      <HomePricing />
      <HomeCta />
    </div>
  );
}

export { Landing };
