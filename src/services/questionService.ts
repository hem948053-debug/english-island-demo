import type { AppData } from '../types/app'
import type { Question } from '../types/learning'
import { createQuestionPlan } from './learningEngine/questionEngine'
import { buildReinforcementQuestion } from './learningEngine/retryEngine'
import { createLessonQuestionPlan } from './learningEngine/lessonFlow'
import { localDate } from './dateService'
import { learningBudget, type StudyMinutes } from './learningEngine/learningBudget'

export function canSubmitQuestionAnswer(item: Question, answer: string | null): boolean {
  if (!answer) return false
  if (item.type === 'full-spelling') return /^[a-z]{1,40}$/i.test(answer.trim())
  if (item.variant !== 'order') return Boolean(item.optionIds?.includes(answer))
  try {
    const tokens: unknown = JSON.parse(answer)
    return Array.isArray(tokens) && tokens.length === item.optionIds?.length && tokens.every(value => typeof value === 'string')
      && [...tokens].sort().join('\u0000') === [...(item.optionIds ?? [])].sort().join('\u0000')
  } catch { return false }
}

export function normalizeQuestionAnswer(question: Question, answer: string): string {
  return question.type === 'full-spelling' ? answer.trim().toLowerCase() : answer
}

// Compatibility entry for callers that only need a different-cue reinforcement question.
export function buildRetryQuestion(data: AppData, source: Question, serial: number): Question | undefined {
  return buildReinforcementQuestion(data, source, serial)
}

export function buildQuestionPlan(data: AppData, unitId: string, newWordIds: string[], reviewWordIds: string[], date?: string, minutes?: StudyMinutes): Question[] {
  if (newWordIds.length) return createLessonQuestionPlan(data, unitId, newWordIds, reviewWordIds, date ?? localDate(), learningBudget(minutes ?? data.settings.studyTargetMinutes).lessonQuestions)
  return createQuestionPlan(data, unitId, newWordIds, reviewWordIds, date).questions
}
