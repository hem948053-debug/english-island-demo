import type { AppData } from '../../types/app'
import { planSession } from './sessionPlanner'
import { mistakePool } from './mistakePool'
import { studyAnalytics } from './studyAnalytics'
import { canPracticeWord, resolveLearningPolicy } from './learningPolicy'

/** Derived on each read: never regenerates or overwrites an already-started lesson. */
export function dailyLearningTasks(data: AppData, date: string) {
  const course = data.courses.find(item => item.active && item.id === data.userProgress.activeCourseId) ?? data.courses.find(item => item.active)
  const units = new Set(data.units.filter(unit => unit.courseId === course?.id && unit.status === 'ready').map(unit => unit.id))
  const dueWordIds = data.words.filter(word => units.has(word.unitId) && canPracticeWord(data, word) && (data.wordProgress[word.id]?.firstSeenAt || data.wordProgress[word.id]?.firstLearnedAt)
    && data.wordProgress[word.id].nextReviewAt && data.wordProgress[word.id].nextReviewAt! <= date).map(word => word.id)
  const mistakes = course ? mistakePool(data, course.id) : []
  const lesson = planSession(data, date, { type: 'lesson' })
  const review = planSession(data, date, { type: 'review' })
  const active = data.activeSession
  return { date, dueWordIds, mistakeWordIds: [...new Set(mistakes.map(item => item.wordId))],
    contentGapWordIds: data.words.filter(word => units.has(word.unitId) && resolveLearningPolicy(data, word).gaps.length).map(word => word.id),
    newWordIds: active ? active.newWordIds : lesson?.newWordIds ?? [], reviewWordIds: active ? active.reviewWordIds : review?.reviewWordIds ?? [],
    remainingQuestions: active ? active.questionPlan.length - active.currentQuestionIndex : 0,
    resumeSessionId: active?.id, analytics: studyAnalytics(data, date) }
}
