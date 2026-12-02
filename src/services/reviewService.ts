import type { AppData } from '../types/app'
import type { QuestionType } from '../types/learning'
import type { WordProgress } from '../types/progress'
import { recordAnswer } from './learningEngine/masteryEngine'
import { reviewCandidates } from './learningEngine/reviewScheduler'

export { reviewInterval } from './learningEngine/reviewScheduler'

export function updateWordProgress(progress: WordProgress | undefined, wordId: string, type: QuestionType, correct: boolean, date: string): WordProgress {
  const id = `adapter:${wordId}:${date}:${(progress?.correctCount ?? 0) + (progress?.wrongCount ?? 0) + 1}`
  return recordAnswer(progress, { evidenceId: id, wordId, question: { id, type }, correct, date,
    attemptNumber: 1, hintUsed: false, answeredAt: `${date}T12:00:00.000Z` })
}

export function dueReviewWordIds(data: AppData, date: string, courseId: string): string[] {
  return reviewCandidates(data, date, courseId, 'due').slice(0, 8).map(item => item.wordId)
}
