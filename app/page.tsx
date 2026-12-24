import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { StoryExperienceShell } from "@/components/experience/StoryExperienceShell";
import { HowItWorksSection } from "@/components/sections/HowItWorksSection";
import { ExploreInteriorSection } from "@/components/sections/ExploreInteriorSection";
import { DaycarePreviewSection } from "@/components/sections/DaycarePreviewSection";
import { WhyLittleStepsSection } from "@/components/sections/WhyLittleStepsSection";
import { TrustSafetySection } from "@/components/sections/TrustSafetySection";
import { ClosingCtaSection } from "@/components/sections/ClosingCtaSection";

export default function HomePage() {
  return (
    <SmoothScrollProvider>
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main id="main-content" className="relative flex-1">
          <StoryExperienceShell>
            <HowItWorksSection />
            <ExploreInteriorSection />
            <DaycarePreviewSection />
            <WhyLittleStepsSection />
            <TrustSafetySection />
            <ClosingCtaSection />
          </StoryExperienceShell>
        </main>
        <div className="relative z-20 bg-[#FAF2E8]">
          <Footer />
        </div>
      </div>
    </SmoothScrollProvider>
  );
}
