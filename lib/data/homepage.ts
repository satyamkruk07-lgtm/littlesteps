import type {
  CareBookingMode,
  ChildAgeBand,
  HeroStoryChapter,
  JourneyFlow,
  NavItem,
  PlaceholderDaycarePreview,
  RhythmChapter,
  SafetySafeguard,
  WhyPillar,
} from "@/types";

export const HERO_STORY_CHAPTERS: HeroStoryChapter[] = [
  {
    index: 0,
    id: "story-scene-0",
    stepCode: "01",
    badge: "Scene 01 · Welcome",
    title: "Welcome to Little Steps",
    description:
      "Step onto a calm miniature campus combining sunlit indoor nurture rooms, outdoor play meadows, and clear booking pathways.",
    cueLabel: "Full campus panorama",
    accentTone: "peach",
  },
  {
    index: 1,
    id: "story-scene-1",
    stepCode: "02",
    badge: "Scene 02 · Childhood First",
    title: "Explore the childcare world",
    description:
      "Every participating centre balances gentle tactile play spaces, age-banded classrooms, and verified educator ratios for infants through school-age children.",
    cueLabel: "Playground & welcoming porch",
    accentTone: "mint",
  },
  {
    index: 2,
    id: "story-scene-2",
    stepCode: "03",
    badge: "Scene 03 · 24×7 Flexible Care",
    title: "Discover flexible childcare",
    description:
      "From pre-dawn hospital shift drop-offs to golden twilight care and serene overnight rests, verified availability expands beyond rigid 9-to-5 bells.",
    cueLabel: "Twilight lanterns & evening sunroom",
    accentTone: "lavender",
  },
  {
    index: 3,
    id: "story-scene-3",
    stepCode: "04",
    badge: "Scene 04 · Trusted Discovery",
    title: "Explore trusted centres seamlessly",
    description:
      "Move naturally into live mode and age-group filters backed by atomic capacity checks and mandatory provider verification.",
    cueLabel: "Elevated transition ahead",
    accentTone: "sky",
  },
];

export const HOMEPAGE_NAV_ITEMS: NavItem[] = [
  { id: "how-it-works", label: "How It Works", href: "#how-it-works" },
  { id: "explore-interior", label: "Interior", href: "#explore-interior" },
  { id: "daycare-preview", label: "Discovery", href: "#daycare-preview" },
  { id: "why-little-steps", label: "24×7 Vision", href: "#why-little-steps" },
  { id: "trust-safety", label: "Trust & Safety", href: "#trust-safety" },
];

export const RHYTHM_CHAPTERS: RhythmChapter[] = [
  {
    id: "morning",
    timeWindow: "06:00 – 11:30",
    phaseLabel: "Early Dawn Care",
    title: "Calm transitions before early commutes begin",
    description:
      "Families starting hospital rounds, studio shifts, or early flights can reserve pre-opening hourly slots at verified centers equipped with quiet morning welcome rooms.",
    accentTone: "peach",
    careMode: "Hourly Drop-In · Early Check-In",
  },
  {
    id: "daytime",
    timeWindow: "11:30 – 17:30",
    phaseLabel: "Core Discovery",
    title: "Play-led routines matched by developmental stage",
    description:
      "Search daytime or ongoing monthly enrollment filtered cleanly across Infant, Toddler, Preschool, and School-Age bands with transparent age-group capacity checks.",
    accentTone: "mint",
    careMode: "Full-Day · Monthly Plan",
  },
  {
    id: "evening",
    timeWindow: "17:30 – 22:00",
    phaseLabel: "Extended Dusk",
    title: "Unrushed pickup windows for evening schedules",
    description:
      "When work runs past standard 5 PM pickup, extend care into warm dinner-and-story evening blocks without juggling unvetted last-minute arrangements.",
    accentTone: "sky",
    careMode: "Hourly Extension · Twilight Block",
  },
  {
    id: "overnight",
    timeWindow: "22:00 – 06:00",
    phaseLabel: "Overnight Nook",
    title: "Restful night-shift care in serene sleep suites",
    description:
      "Designed for night-shift nurses, emergency responders, and traveling guardians needing pre-approved overnight supervision inside licensed childcare facilities.",
    accentTone: "lavender",
    careMode: "24×7 Overnight Window",
  },
];

export const JOURNEY_FLOWS: Record<"parents" | "providers", JourneyFlow> = {
  parents: {
    audience: "parents",
    tabLabel: "For Parents & Guardians",
    headline: "Find trusted childcare in three simple steps",
    subtitle:
      "Browse verified centres, check open hours for your child's age group, and coordinate directly with your care team.",
    steps: [
      {
        stepNumber: "01",
        title: "Find Care That Fits Your Schedule",
        description:
          "Browse trusted daycare centres open across early mornings, daytime hours, evenings, overnight care, and monthly routines tailored to your child's age.",
        highlight: "Hourly, daily & monthly options",
        accentTone: "peach",
      },
      {
        stepNumber: "02",
        title: "Request an Available Slot",
        description:
          "Choose an open time window or monthly care option that matches your routine. Availability updates alongside open classroom spots as you book.",
        highlight: "Live Availability Checks",
        accentTone: "mint",
      },
      {
        stepNumber: "03",
        title: "Connect with Your Care Centre",
        description:
          "Track every step from request through pickup clearly, while your private phone contact stays protected until the centre accepts your booking.",
        highlight: "Privacy-first family contact",
        accentTone: "sky",
      },
    ],
  },
  providers: {
    audience: "providers",
    tabLabel: "For Childcare Centres",
    headline: "Welcome families into your available hours",
    subtitle:
      "Childcare centres verify credentials privately, publish real classroom openings, and coordinate requests from one calm place.",
    steps: [
      {
        stepNumber: "01",
        title: "Complete Centre Verification",
        description:
          "Share your licensing and safety records securely during onboarding. Centres become discoverable to parents once verification is approved.",
        highlight: "Verified before publishing",
        accentTone: "lavender",
      },
      {
        stepNumber: "02",
        title: "Share Open Hours & Plans",
        description:
          "Offer hourly, daily, overnight, and monthly availability alongside your room capacities so drop-ins and regular enrollments stay balanced.",
        highlight: "Live Classroom Capacity",
        accentTone: "mint",
      },
      {
        stepNumber: "03",
        title: "Accept & Coordinate Requests",
        description:
          "Review parent booking requests, confirm available times smoothly, and keep daily family arrivals well organized.",
        highlight: "Clear booking workflow",
        accentTone: "peach",
      },
    ],
  },
};

export const CARE_MODE_LABELS: Record<CareBookingMode | "all", string> = {
  all: "All Care Modes",
  hourly: "Hourly Care",
  daily: "Full-Day",
  overnight: "24×7 Overnight",
  monthly: "Monthly Plan",
};

export const AGE_BAND_LABELS: Record<ChildAgeBand | "all", string> = {
  all: "All Ages",
  infant: "Infant",
  toddler: "Toddler",
  preschool: "Preschool",
  school_age: "School-Age",
};

/**
 * Clearly marked illustrative placeholder cards demonstrating the discovery grid
 * prior to live database provider onboarding. No fabricated reviews or ratings.
 */
export const DAYCARE_PLACEHOLDER_PREVIEWS: PlaceholderDaycarePreview[] = [
  {
    id: "preview-nordic-nest",
    previewTag: "Illustrative Preview · Sample 01",
    name: "Sample Sunbeam Early Nest",
    neighborhoodLabel: "Placeholder District · Central Transit Zone",
    summary:
      "Demonstrates a daylight-filled infant & toddler layout supporting flexible morning hourly slots and consistent monthly plans.",
    supportedModes: ["hourly", "daily", "monthly"],
    ageBands: ["infant", "toddler"],
    sampleAvailabilityLabel: "Sample schedule: 06:30 – 19:30 window",
    samplePricingLabel: "Placeholder tiers: Hourly · Daily · Monthly",
    safetyPreviewBadge: "Preview Gate: Document Review Workflow",
    accentTone: "peach",
  },
  {
    id: "preview-moonbeam-house",
    previewTag: "Illustrative Preview · Sample 02",
    name: "Sample Moonbeam 24×7 Carehouse",
    neighborhoodLabel: "Placeholder District · Hospital Corridor",
    summary:
      "Illustrates round-the-clock care built for clinical and shift-working families seeking quiet twilight and overnight rest rooms.",
    supportedModes: ["hourly", "overnight", "monthly"],
    ageBands: ["toddler", "preschool", "school_age"],
    sampleAvailabilityLabel: "Sample schedule: 24×7 rotational blocks",
    samplePricingLabel: "Placeholder tiers: Hourly · Overnight · Monthly",
    safetyPreviewBadge: "Preview Gate: Caregiver Check Workflow",
    accentTone: "lavender",
  },
  {
    id: "preview-willow-grove",
    previewTag: "Illustrative Preview · Sample 03",
    name: "Sample Willow Atelier Nursery",
    neighborhoodLabel: "Placeholder District · Parkside Quarter",
    summary:
      "Showcases sensory preschool studios and structured school-age after-hours care with strict age-group slot allocation.",
    supportedModes: ["daily", "monthly"],
    ageBands: ["preschool", "school_age"],
    sampleAvailabilityLabel: "Sample schedule: 08:00 – 21:00 weekdays",
    samplePricingLabel: "Placeholder tiers: Full-Day · Monthly",
    safetyPreviewBadge: "Preview Gate: Capacity Guard Enabled",
    accentTone: "mint",
  },
  {
    id: "preview-linden-harbor",
    previewTag: "Illustrative Preview · Sample 04",
    name: "Sample Linden Evening Sanctuary",
    neighborhoodLabel: "Placeholder District · Riverside Commons",
    summary:
      "Represents calm late-evening drop-in support for families coordinating travel, conferences, or rotating hospitality shifts.",
    supportedModes: ["hourly", "daily", "overnight"],
    ageBands: ["infant", "toddler", "preschool"],
    sampleAvailabilityLabel: "Sample schedule: 15:00 – 07:00 overnight",
    samplePricingLabel: "Placeholder tiers: Hourly · Daily · Overnight",
    safetyPreviewBadge: "Preview Gate: Masked Parent Contact",
    accentTone: "sky",
  },
];

export const WHY_PILLARS: WhyPillar[] = [
  {
    id: "round-the-clock",
    eyebrow: "24×7 Care Architecture",
    title: "Built around real family hours, not rigid office bells",
    description:
      "Life spans hospital night shifts, cross-timezone work, and unexpected travel delays. Little Steps structures hourly, full-day, overnight, and monthly windows in one calm place.",
    detailPoints: [
      "Morning, twilight & overnight slot windows",
      "Uniform age-group matching across every booking type",
    ],
    accentTone: "peach",
    spanClass: "lg:col-span-7",
  },
  {
    id: "unified-capacity",
    eyebrow: "Atomic Reservation Engine",
    title: "Single-source capacity that prevents overbooking",
    description:
      "Monthly subscriptions and short-notice hourly bookings draw from one synchronized physical room ceiling, so guaranteed places stay genuinely available.",
    detailPoints: [
      "Unified ceiling across monthly & drop-in spots",
      "Non-overlapping child schedule enforcement",
    ],
    accentTone: "mint",
    spanClass: "lg:col-span-5",
  },
  {
    id: "minimal-child-data",
    eyebrow: "Data Minimization",
    title: "Child privacy respected by schema design",
    description:
      "Only essential booking details—first name and general developmental age band—are collected. No sprawling medical dossiers or unnecessary sensitive child documents live online.",
    detailPoints: [
      "Minimal child attributes only",
      "Visible to centers strictly during active requests",
    ],
    accentTone: "sky",
    spanClass: "lg:col-span-5",
  },
  {
    id: "clear-lifecycle",
    eyebrow: "Transparent Statuses",
    title: "Predictable coordination from request to pickup",
    description:
      "Parents and childcare teams share clear status states—requested, accepted, completed, or cancelled—without ambiguous email threads or unconfirmed guesswork.",
    detailPoints: [
      "Auditable booking & subscription transitions",
      "Strict ownership isolation per family and center",
    ],
    accentTone: "lavender",
    spanClass: "lg:col-span-7",
  },
];

export const SAFETY_SAFEGUARDS: SafetySafeguard[] = [
  {
    id: "verification-gate",
    tabTitle: "Mandatory Center Verification",
    shortTag: "Zero Self-Publishing",
    headline: "Providers cannot list centers publicly before administrative approval",
    description:
      "Even after creating an organization profile, childcare operators keep centers hidden until verification documents pass review. If core license or organization identity changes later, centers automatically pause until re-checked.",
    guarantees: [
      "Private credential storage blocked from public reads",
      "Approved documents locked against silent post-approval tampering",
      "Automatic center unpublishing on license or status changes",
    ],
    accentTone: "lavender",
  },
  {
    id: "child-minimization",
    tabTitle: "Privacy-First Child Profiles",
    shortTag: "Need-to-Know Access",
    headline: "Child information stays minimal and scoped exclusively to active bookings",
    description:
      "Little Steps strictly stores a child's first name and general age group—never sensitive medical history, dates of birth, ID numbers, or uploaded photos. Providers can view a child record only while an active booking exists at their center.",
    guarantees: [
      "Strictly scoped parent-owned child profiles",
      "Zero unnecessary medical or biometric child fields",
      "Automatic visibility expiry outside requested or accepted care",
    ],
    accentTone: "mint",
  },
  {
    id: "contact-shield",
    tabTitle: "Masked Parent Contact",
    shortTag: "Accept-First Privacy",
    headline: "Guardian phone numbers remain shielded until a request is accepted",
    description:
      "Browsing or even receiving an initial care request never exposes a guardian's private phone number. Direct contact unlocks only once the provider accepts the booking—or afterward if the parent explicitly consents.",
    guarantees: [
      "Parent profile directory inaccessible to providers",
      "Phone visibility gated to accepted booking states",
      "Opt-in toggle for any post-completion contact sharing",
    ],
    accentTone: "peach",
  },
  {
    id: "capacity-integrity",
    tabTitle: "Guaranteed Room Capacity",
    shortTag: "Transactional Locks",
    headline: "Concurrent drop-ins and monthly plans can never exceed safe room limits",
    description:
      "Every booking reservation validates the center's total physical capacity against active monthly enrollments and concurrent hourly/daily slots under strict database locking, helping centers honor safe supervision ratios.",
    guarantees: [
      "Serialized lock hierarchy prevents race conditions",
      "Pre-booked time windows cannot alter times after families reserve",
      "No simultaneous double-bookings for the same child",
    ],
    accentTone: "sky",
  },
];
