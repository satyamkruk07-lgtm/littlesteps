"use client";

import { useSyncExternalStore } from "react";
import type { ChapterTone } from "@/components/experience/story-chapters";

export type InteriorZoneId =
  | "reception"
  | "classroom"
  | "activity"
  | "reading"
  | "play"
  | "resting";

export interface ExperienceUiState {
  tone: ChapterTone;
  activeChapterIndex: number;
  activeSectionId: string;
  activeInteriorZone: InteriorZoneId;
}

const DEFAULT_STATE: ExperienceUiState = {
  tone: "day",
  activeChapterIndex: 0,
  activeSectionId: "chapter-01-welcome",
  activeInteriorZone: "reception",
};

let currentState: ExperienceUiState = DEFAULT_STATE;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setExperienceUiState(partial: Partial<ExperienceUiState>): void {
  const next: ExperienceUiState = {
    tone: partial.tone ?? currentState.tone,
    activeChapterIndex:
      partial.activeChapterIndex ?? currentState.activeChapterIndex,
    activeSectionId: partial.activeSectionId ?? currentState.activeSectionId,
    activeInteriorZone:
      partial.activeInteriorZone ?? currentState.activeInteriorZone,
  };

  if (
    next.tone === currentState.tone &&
    next.activeChapterIndex === currentState.activeChapterIndex &&
    next.activeSectionId === currentState.activeSectionId &&
    next.activeInteriorZone === currentState.activeInteriorZone
  ) {
    return;
  }

  currentState = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ExperienceUiState {
  return currentState;
}

function getServerSnapshot(): ExperienceUiState {
  return DEFAULT_STATE;
}

export function useExperienceUiState(): ExperienceUiState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
