import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { StoryExperienceShell } from "@/components/experience/StoryExperienceShell";
import { HowItWorksSection } from "@/components/sections/HowItWorksSection";
import { DaycarePreviewSection } from "@/components/sections/DaycarePreviewSection";
import { WhyLittleStepsSection } from "@/components/sections/WhyLittleStepsSection";
import { TrustSafetySection } from "@/components/sections/TrustSafetySection";
import { ClosingCtaSection } from "@/components/sections/ClosingCtaSection";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main-content" className="relative flex-1">
        <StoryExperienceShell />
        <div className="relative z-20 bg-background">
          <HowItWorksSection />
          <DaycarePreviewSection />
          <WhyLittleStepsSection />
          <TrustSafetySection />
          <ClosingCtaSection />
        </div>
      </main>
      <div className="relative z-20 bg-background">
        <Footer />
      </div>
    </div>
  );
}
