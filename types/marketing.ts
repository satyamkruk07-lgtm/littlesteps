export type CareBookingMode = "hourly" | "daily" | "overnight" | "monthly";

export type ChildAgeBand = "infant" | "toddler" | "preschool" | "school_age";

export type PastelTone = "peach" | "mint" | "sky" | "lavender";

export interface NavItem {
  id: string;
  label: string;
  href: string;
}

export interface HeroStoryChapter {
  index: number;
  id: string;
  stepCode: string;
  badge: string;
  title: string;
  description: string;
  cueLabel: string;
  accentTone: PastelTone;
}

export interface RhythmChapter {
  id: string;
  timeWindow: string;
  phaseLabel: string;
  title: string;
  description: string;
  accentTone: PastelTone;
  careMode: string;
}

export interface HowItWorksStep {
  stepNumber: string;
  title: string;
  description: string;
  highlight: string;
  accentTone: PastelTone;
}

export interface JourneyFlow {
  audience: "parents" | "providers";
  tabLabel: string;
  headline: string;
  subtitle: string;
  steps: HowItWorksStep[];
}

export interface PlaceholderDaycarePreview {
  id: string;
  previewTag: string;
  name: string;
  neighborhoodLabel: string;
  summary: string;
  supportedModes: CareBookingMode[];
  ageBands: ChildAgeBand[];
  sampleAvailabilityLabel: string;
  samplePricingLabel: string;
  safetyPreviewBadge: string;
  accentTone: PastelTone;
}

export interface WhyPillar {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  detailPoints: string[];
  accentTone: PastelTone;
  spanClass: string;
}

export interface SafetySafeguard {
  id: string;
  tabTitle: string;
  shortTag: string;
  headline: string;
  description: string;
  guarantees: string[];
  accentTone: PastelTone;
}
