export type Skill = 'meaning' | 'listening' | 'spelling' | 'sentence'
export type WordLearningStage = 'introduced' | 'recognizing' | 'recalling' | 'producing' | 'mastered'

export interface SkillError {
  evidenceId: string
  questionId: string
  skill: Skill
  date: string
  attemptNumber: number
  hintUsed: boolean
  answeredAt: string
}

export interface DailySkillEvidence {
  gain: Record<Skill, number>
  loss: Record<Skill, number>
  failedSkills: Skill[]
}

export interface LegacyWordProgress {
  wordId: string
  mastery: number
  correctCount: number
  wrongCount: number
  lastReviewedAt?: string
  nextReviewAt?: string
  firstLearnedAt?: string
  masteryChangeDate?: string
  masteryChangeAmount?: number
  dailyGain?: number
  dailyLoss?: number
  lastWrongAt?: string
}

export interface WordSkillProgress extends LegacyWordProgress {
  testedSkills?: Skill[]
  reviewSchedule?: { intervalDays: number; successStreak: number; lapses: number; lastSuccessDate?: string }
  mistakes?: Partial<Record<Skill, MistakeRecord>>
  meaning: number
  listening: number
  spelling: number
  sentence: number
  overallMastery: number
  firstSeenAt?: string
  successfulDays: string[]
  recentErrors: SkillError[]
  stage: WordLearningStage
  dailySkillEvidence: Record<string, DailySkillEvidence>
  processedEvidenceIds: string[]
  legacyMastery?: number
}

export interface MistakeRecord {
  errorCount: number
  lastWrongAt: string
  successfulReviewDays: string[]
  resolved: boolean
}

/** Compatibility name; learning rules now use the four skills, not mastery. */
export type WordProgress = WordSkillProgress

export interface UserProgress {
  coins: number
  stars: number
  completedDays: string[]
  completedLessonIds: string[]
  completedUnitIds: string[]
  activeCourseId?: string
  activeUnitId?: string
}
