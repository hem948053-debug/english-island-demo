import type { Course, SentencePattern, Unit, Word } from './content'
import type { DailyStats, LearningSession } from './learning'
import type { PetState } from './pets'
import type { UserProgress, WordProgress } from './progress'
import type { UserSettings } from './settings'

export const SCHEMA_VERSION = 3 as const

export interface AppData {
  storageRevision?: number
  recoveryGeneration?: string
  familyFeedback?: FamilyFeedback[]
  schemaVersion: typeof SCHEMA_VERSION
  courses: Course[]
  units: Unit[]
  words: Word[]
  sentencePatterns: SentencePattern[]
  wordProgress: Record<string, WordProgress>
  userProgress: UserProgress
  petState: PetState
  settings: UserSettings
  activeSession?: LearningSession
  sessionHistory: LearningSession[]
  dailyStats: Record<string, DailyStats>
  rewardLedger: { lessonIds: string[]; reviewKeys: string[]; eggDates: string[] }
}

export interface FamilyFeedback {
  date: string
  engagement: 'keen' | 'okay' | 'reluctant'
  difficulty: 'easy' | 'just-right' | 'hard'
  notes: string
  savedAt: string
}
