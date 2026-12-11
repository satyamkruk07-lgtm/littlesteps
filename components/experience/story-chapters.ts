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
    index: 0,
    stepCode: "01",
    navLabel: "Welcome",
    eyebrow: "01 · Welcome",
    headlineSegments: [
      { text: "A brighter beginning" },
      { text: "starts with" },
      { text: "the right care.", emphasis: true },
    ],
    description:
      "Discover a thoughtful childcare experience designed around little moments, growing minds and everyday peace of mind.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.0,
    cta: {
      label: "Discover Little Steps",
      target: "#daycare-preview",
    },
  },
  {
    id: "chapter-02-first-steps",
    index: 1,
    stepCode: "02",
    navLabel: "First Steps",
    eyebrow: "02 · First Steps",
    headlineSegments: [
      { text: "Every little step" },
      { text: "deserves" },
      { text: "thoughtful care.", emphasis: true },
    ],
    description:
      "A welcoming environment gives children room to explore, build confidence and enjoy their everyday journey.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.2,
  },
  {
    id: "chapter-03-play-learn",
    index: 2,
    stepCode: "03",
    navLabel: "Play & Learn",
    eyebrow: "03 · Play & Learn",
    headlineSegments: [
      { text: "Room to play." },
      { text: "Space to" },
      { text: "grow.", emphasis: true },
    ],
    description:
      "Make room for curiosity, joyful discovery and the little adventures that make every day special.",
    alignment: "left",
    tone: "day",
    waypointProgress: 0.4,
  },
  {
    id: "chapter-04-care-around-the-clock",
    anchorAliasId: "about",
    index: 3,
    stepCode: "04",
    navLabel: "24×7 Care",
    eyebrow: "04 · Care Around the Clock",
    headlineSegments: [
      { text: "Care that fits" },
      { text: "the rhythm" },
      { text: "of your day.", emphasis: true },
    ],
    description:
      "Explore childcare possibilities designed to help families navigate their changing schedules.",
    alignment: "left",
    tone: "dusk",
    waypointProgress: 0.6,
  },
  {
    id: "chapter-05-trusted-care",
    index: 4,
    stepCode: "05",
    navLabel: "Trusted Care",
    eyebrow: "05 · Trusted Care",
    headlineSegments: [
      { text: "Confidence starts" },
      { text: "with thoughtful" },
      { text: "connections.", emphasis: true },
    ],
    description:
      "Explore a childcare experience where clear information and thoughtful choices help families make informed decisions.",
    alignment: "right",
    tone: "dusk",
    waypointProgress: 0.8,
  },
  {
    id: "chapter-06-discover",
    index: 5,
    stepCode: "06",
    navLabel: "Discover",
    eyebrow: "06 · Discover",
    headlineSegments: [
      { text: "Discover the care" },
      { text: "that feels" },
      { text: "right.", emphasis: true },
    ],
    description:
      "Take the next step and explore what Little Steps can offer your family.",
    alignment: "center",
    tone: "day",
    waypointProgress: 1.0,
    cta: {
      label: "Explore How It Works",
      target: "#how-it-works",
    },
  },
] as const;

export function getFullHeadlineText(
  segments: readonly HeadlineSegment[],
): string {
  return segments.map((s) => s.text).join(" ");
}
