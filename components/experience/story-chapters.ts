import type { InteriorZoneId } from "@/lib/experience/experience-store";

export type ChapterAlignment = "left" | "right" | "center";
export type ChapterTone = "day" | "dusk";

export interface HeadlineSegment {
  text: string;
  emphasis?: boolean;
}

export interface StoryChapterCta {
  label: string;
  target: string;
}

export interface StoryChapterSpec {
  id: string;
  targetSectionId: string;
  anchorAliasId?: string;
  index: number;
  stepCode: string;
  navLabel: string;
  eyebrow: string;
  headlineSegments: readonly HeadlineSegment[];
  description: string;
  alignment: ChapterAlignment;
  tone: ChapterTone;
  waypointProgress: number;
  cta?: StoryChapterCta;
}

export const STORY_CHAPTERS: readonly StoryChapterSpec[] = [
  {
    id: "chapter-01-welcome",
    targetSectionId: "chapter-01-welcome",
    index: 0,
    stepCode: "01",
    navLabel: "Welcome",
    eyebrow: "01 · Welcome to Little Steps",
    headlineSegments: [
      { text: "A brighter beginning" },
      { text: "starts with" },
      { text: "the right care.", emphasis: true },
    ],
    description:
      "Step onto a contemporary childcare campus designed around flexible family hours, calm sunlit spaces, and transparent verification.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.0,
    cta: {
      label: "Explore the Campus",
      target: "#how-it-works",
    },
  },
  {
    id: "chapter-02-how-it-works",
    targetSectionId: "how-it-works",
    index: 1,
    stepCode: "02",
    navLabel: "How It Works",
    eyebrow: "02 · How It Works",
    headlineSegments: [
      { text: "Simple pathways" },
      { text: "built for" },
      { text: "every schedule.", emphasis: true },
    ],
    description:
      "Browse verified centres, check open classroom slots in real time, and coordinate care from request to pickup in one calm place.",
    alignment: "right",
    tone: "day",
    waypointProgress: 0.16,
  },
  {
    id: "chapter-03-interior",
    targetSectionId: "explore-interior",
    index: 2,
    stepCode: "03",
    navLabel: "Interior",
    eyebrow: "03 · Inside the Campus",
    headlineSegments: [
      { text: "Warm classrooms," },
      { text: "quiet nooks &" },
      { text: "room to breathe.", emphasis: true },
    ],
    description:
      "Step inside the timber-and-glass pavilion to tour welcoming reception lockers, bright classrooms, reading corners, indoor play, and quiet resting suites.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.36,
  },
  {
    id: "chapter-04-discovery",
    targetSectionId: "daycare-preview",
    index: 3,
    stepCode: "04",
    navLabel: "Play & Discovery",
    eyebrow: "04 · Play & Learn",
    headlineSegments: [
      { text: "Room to play." },
      { text: "Discovery that" },
      { text: "fits your family.", emphasis: true },
    ],
    description:
      "Explore natural outdoor courtyard spaces alongside interactive sample filters across hourly, full-day, overnight, and monthly care.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.56,
  },
  {
    id: "chapter-05-care-24x7",
    targetSectionId: "why-little-steps",
    anchorAliasId: "about",
    index: 4,
    stepCode: "05",
    navLabel: "24×7 Care",
    eyebrow: "05 · Care Around the Clock",
    headlineSegments: [
      { text: "Care that fits" },
      { text: "the rhythm" },
      { text: "of your day.", emphasis: true },
    ],
    description:
      "Early commutes, hospital shifts, and evening extensions call for predictable 24×7 care windows backed by unified physical room limits.",
    alignment: "left",
    tone: "dusk",
    waypointProgress: 0.72,
  },
  {
    id: "chapter-06-trust-safety",
    targetSectionId: "trust-safety",
    index: 5,
    stepCode: "06",
    navLabel: "Trust & Safety",
    eyebrow: "06 · Trust & Safety",
    headlineSegments: [
      { text: "Peace of mind" },
      { text: "enforced in" },
      { text: "the architecture.", emphasis: true },
    ],
    description:
      "Verification gates, minimal child records, masked parent contact, and single-ceiling slot capacity protect children and families by design.",
    alignment: "right",
    tone: "dusk",
    waypointProgress: 0.86,
  },
  {
    id: "chapter-07-discover",
    targetSectionId: "discover-campus",
    index: 6,
    stepCode: "07",
    navLabel: "Discover",
    eyebrow: "07 · Discover Little Steps",
    headlineSegments: [
      { text: "Thoughtful childcare," },
      { text: "morning," },
      { text: "noon & night.", emphasis: true },
    ],
    description:
      "Return to the full campus overview and begin exploring flexible childcare designed around growing minds.",
    alignment: "center",
    tone: "day",
    waypointProgress: 1.0,
    cta: {
      label: "Explore Sample Filters",
      target: "#daycare-preview",
    },
  },
] as const;

export const INTERIOR_ZONES: readonly {
  id: InteriorZoneId;
  code: string;
  label: string;
  summary: string;
}[] = [
  {
    id: "reception",
    code: "01",
    label: "Reception",
    summary: "Welcoming check-in desk, biophilic greenery & family coat cubbies.",
  },
  {
    id: "classroom",
    code: "02",
    label: "Bright Classroom",
    summary: "Child-height oak tables, sunlit atrium glazing & open supply shelving.",
  },
  {
    id: "activity",
    code: "03",
    label: "Activity Studio",
    summary: "Solid oak painting easels, studio bench & kinetic nursery mobile.",
  },
  {
    id: "reading",
    code: "04",
    label: "Reading Corner",
    summary: "Plush bouclé rug, low timber lounge bench & picture-book shelves.",
  },
  {
    id: "play",
    code: "05",
    label: "Indoor Play",
    summary: "Low oak balance beam, tactile blocks & soft circular activity mat.",
  },
  {
    id: "resting",
    code: "06",
    label: "Quiet Rest Nook",
    summary: "Low slatted timber cots sheltered behind acoustic oak louver slats.",
  },
] as const;

export function getFullHeadlineText(
  segments: readonly HeadlineSegment[],
): string {
  return segments.map((s) => s.text).join(" ");
}
