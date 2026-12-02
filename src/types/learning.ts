export type LearningStage = 'learn' | 'listen' | 'imageWord' | 'spell' | 'sentence' | 'adventure' | 'reward' | 'hatch' | 'completed'
import type { Skill } from './progress'
export interface AudioEvidence {
  id: string
  sessionId?: string
  questionId?: string
  text: string
  rate: number
  mode: 'auto' | 'manual' | 'slow'
  status: 'attempted' | 'started' | 'completed' | 'cancelled' | 'failed' | 'muted'
  attemptedAt: string
  startedAt?: string
  completedAt?: string
  source?: 'recording' | 'tts'
  reason?: string
}
export type QuestionType = 'listen-image' | 'listen-word' | 'image-word' | 'spell' | 'sentence' | 'adventure'
  | 'chinese-word' | 'missing-letter' | 'missing-letters' | 'letter-order' | 'full-spelling' | 'sentence-fill' | 'sentence-order' | 'sentence-listening'
  | 'textbook-choice' | 'textbook-order'

export type SentenceScaffold = 'bilingual' | 'audio' | 'context'

export interface Question {
  textbook?: { exerciseId: string; knowledgeId: string; skill: Skill; explanation: string; answerAudioText?: string }
  phase?: 'understanding' | 'listening' | 'spelling' | 'application' | 'review'
  id: string
  type: QuestionType
  wordId?: string
  prompt: string
  optionIds?: string[]
  correctAnswer: string
  variant?: 'choice' | 'blank' | 'visual' | 'text' | 'listen' | 'order'
  attempts?: number
  audioText?: string
  slowAudioEnabled?: boolean
  chineseClue?: string
  sentenceScaffold?: SentenceScaffold
  hintUsed?: boolean
}

export interface AnswerRecord {
  audioEvidence?: AudioEvidence
  evidenceStatus?: 'verified' | 'unverified-audio'
  questionId: string
  answer: string
  correct: boolean
  answeredAt: string
  wordId?: string
  questionType: QuestionType
  skill: Skill
  attemptNumber: number
  hintUsed: boolean
  responseTimeMs?: number
  evidenceId: string
  evidenceSource?: 'legacy' | 'recorded'
}

export interface RetryItem {
  wordId: string
  sourceQuestionId: string
  questionId: string
  scheduledIndex: number
  completed: boolean
  generation?: number
  outcome?: 'pending' | 'correct' | 'wrong'
}

export interface RetryDeferral {
  wordId: string
  sourceQuestionId: string
  reason: 'word-limit' | 'session-limit' | 'no-alternate-type' | 'spacing-unavailable'
}

export interface DailyStats {
  studySeconds?: number
  date: string
  sessionsCompleted: number
  newWordsLearned: number
  reviewWordsCompleted: number
  questionsCompleted: number
  studyMinutes: number
}

export interface LearningSession {
  audioEvidence?: Record<string, AudioEvidence[]>
  textbookSection?: 'vocabulary' | 'communication' | 'letters'
  targetMinutes?: 5 | 10 | 15
  studySeconds?: number
  studySecondsByDate?: Record<string, number>
  startingSkills?: Record<string, Record<Skill, number>>
  skillGains?: Record<Skill, number>
  unavailableVisualWordIds?: string[]
  id: string
  date: string
  startedAt: string
  completedAt?: string
  type: 'lesson' | 'review' | 'practice' | 'unit-review'
  status: 'active' | 'completed' | 'abandoned'
  lessonId?: string
  firstTimeLessonCompletion: boolean
  reward?: { stars: number; coins: number; eggGrowth: number }
  courseId: string
  unitId: string
  newWordIds: string[]
  reviewWordIds: string[]
  stage: LearningStage
  questionPlan: Question[]
  currentQuestionIndex: number
  currentQuestionId?: string
  answers: AnswerRecord[]
  correctCount: number
  wrongCount: number
  rewardClaimed: boolean
  learnIndex?: number
  autoPlayedWordIds?: string[]
  autoPlayedQuestionIds?: string[]
  autoPlayedFeedbackIds?: string[]
  retryQueue?: RetryItem[]
  retryAddedQuestionIds?: string[]
  retryDeferrals?: RetryDeferral[]
  selectedAnswer?: string
  questionFeedback?: 'correct' | 'retry' | 'reveal'
  createdAt: string
  updatedAt: string
}
