import type { PastelTone } from "@/types";

interface ToneStyles {
  surface: string;
  badge: string;
  dot: string;
  ring: string;
}

export const TONE_STYLES: Record<PastelTone, ToneStyles> = {
  peach: {
    surface: "bg-[#FFF3EB] border-[#F4C4A8]/55",
    badge: "bg-[#FFE3D1] text-[#9B4228]",
    dot: "bg-[#E07A5F]",
    ring: "ring-[#F7C5A8]/60",
  },
  mint: {
    surface: "bg-[#EFF9F4] border-[#ABD8C2]/60",
    badge: "bg-[#DAF0E6] text-[#225C46]",
    dot: "bg-[#3D8B6F]",
    ring: "ring-[#B6DFCD]/60",
  },
  sky: {
    surface: "bg-[#F0F7FE] border-[#B4D4F1]/65",
    badge: "bg-[#DEECFB] text-[#26547F]",
    dot: "bg-[#3B76AD]",
    ring: "ring-[#BBD8F3]/60",
  },
  lavender: {
    surface: "bg-[#F5F1FD] border-[#CEC0F2]/65",
    badge: "bg-[#EBE4FB] text-[#4E3A8A]",
    dot: "bg-[#6C56AD]",
    ring: "ring-[#D5C9F4]/60",
  },
};
