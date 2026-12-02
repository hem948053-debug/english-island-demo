import type { AppData } from '../../types/app'
import type { SessionRequest } from './sessionPlanner'
import { planSession, quickReviewWordIds } from './sessionPlanner'
import { buildLessonOutlines, RECOMMENDED_NEW_WORDS_PER_DAY } from '../lessonService'
import { lessonContentBlockers } from './contentValidator'
import { hasReviewErrorOn, mistakePool } from './mistakePool'

export type Recommendation = 'continue-new' | 'review-due' | 'review-weak' | 'unit-review' | 'free-practice'
export interface LearningSuggestion { kind: Recommendation; message: string; label: string; request: SessionRequest; minutes: string }
export function shouldSuggestRest(data: AppData, date: string): boolean {
  if (data.activeSession) return false
  if ((data.dailyStats[date]?.studyMinutes ?? 0) >= 30) return true
  const recent = data.sessionHistory.filter(session => session.date === date && session.status === 'completed').slice(-3)
  if (recent.length < 3) return false
  const sinceLast = Date.now() - Date.parse(recent[2].completedAt ?? '')
  return sinceLast >= 0 && sinceLast <= 15 * 60000 && recent.every((session, index) => {
    if (!index) return true
    const gap = Date.parse(session.startedAt) - Date.parse(recent[index - 1].completedAt ?? '')
    return gap >= 0 && gap <= 15 * 60000
  })
}

export function learningRecommendation(data: AppData, date: string): { primary?: LearningSuggestion; alternatives: LearningSuggestion[]; needsContentReview: boolean; restSuggested: boolean } {
  const course = data.courses.find(item => item.active && item.id === data.userProgress.activeCourseId) ?? data.courses.find(item => item.active)
  const units = data.units.filter(unit => unit.courseId === course?.id && unit.status === 'ready')
  const words = data.words.filter(word => units.some(unit => unit.id === word.unitId))
  const quick = quickReviewWordIds(data, date, words)
  const due = quick.filter(id => data.wordProgress[id].nextReviewAt && data.wordProgress[id].nextReviewAt! <= date && data.wordProgress[id].lastReviewedAt !== date)
  const wrongToday = words.some(word => quick.includes(word.id) && hasReviewErrorOn(data, word, date))
  const persistentMistakes = course ? mistakePool(data, course.id).filter(item => item.trainable) : []
  const lesson = planSession(data, date, { type: 'lesson' })
  const needsContentReview = !!lesson && !!lessonContentBlockers(data, lesson.unitId, lesson.newWordIds).length
  const nextNew: LearningSuggestion | undefined = lesson && !needsContentReview ? { kind: 'continue-new', request: { type: 'lesson' }, label: '认识下一组新词', message: '去认识下一组新朋友！', minutes: '8–12分钟' } : undefined
  const review: LearningSuggestion | undefined = planSession(data, date, { type: 'review' }) ? { kind: due.length >= 5 || !wrongToday && due.length ? 'review-due' : 'review-weak', request: { type: 'review' }, label: '快速复习', message: due.length >= 5 ? '今天先复习以前学过的词吧～' : '巩固最容易忘的词，会记得更牢～', minutes: '3–6分钟' } : undefined
  if (review && wrongToday) { review.kind = 'review-weak'; review.message = '刚才有几个词还不太熟，再见一次吧～' }
  if (review && !wrongToday && persistentMistakes.length) { review.kind = 'review-weak'; review.message = '先巩固容易出错的词，再继续认识新朋友～' }
  const completed = [...data.sessionHistory].reverse().find(session => session.type === 'lesson' && session.courseId === course?.id && units.some(unit => unit.id === session.unitId && buildLessonOutlines(unit).every(item => data.userProgress.completedLessonIds.includes(item.id))))
  const completedIndex = completed ? data.sessionHistory.findIndex(session => session.id === completed.id) : -1
  const unitReview: LearningSuggestion | undefined = completed && !data.sessionHistory.slice(completedIndex + 1).some(session => session.type === 'unit-review' && session.unitId === completed.unitId)
    && planSession(data, date, { type: 'unit-review', unitId: completed.unitId }) ? { kind: 'unit-review', request: { type: 'unit-review', unitId: completed.unitId }, label: '单元最后挑战', message: `${units.find(unit => unit.id === completed.unitId)?.title} 的最后挑战准备好啦！`, minutes: '3–6分钟' } : undefined
  const practiceUnit = units.find(unit => unit.id === data.userProgress.activeUnitId && planSession(data, date, { type: 'practice', unitId: unit.id })) ?? units.find(unit => planSession(data, date, { type: 'practice', unitId: unit.id }))
  const practice: LearningSuggestion | undefined = practiceUnit ? { kind: 'free-practice', request: { type: 'practice', unitId: practiceUnit.id }, label: '自由练习', message: '今天记得不错，选喜欢的单词练一练吧！', minutes: '3–6分钟' } : undefined
  const budget = (data.dailyStats[date]?.newWordsLearned ?? 0) >= RECOMMENDED_NEW_WORDS_PER_DAY || (data.dailyStats[date]?.sessionsCompleted ?? 0) >= 2
  const primary = data.activeSession ? { kind: 'continue-new' as const, request: {}, label: '继续这次学习', message: '学习进度已经保存，接着完成吧！', minutes: '继续已保存课程' }
    : (wrongToday || persistentMistakes.length >= 3) && review ? review : due.length >= 5 && review ? review : unitReview ?? (budget && review ? review : nextNew ?? review ?? practice)
  const minutes = data.activeSession?.targetMinutes ?? data.settings.studyTargetMinutes ?? 10
  const alternatives = [nextNew, review, unitReview, practice].filter((item): item is LearningSuggestion => !!item && item !== primary)
  if (primary && !data.activeSession) primary.minutes = `约${minutes}分钟`
  for (const item of alternatives) item.minutes = `约${minutes}分钟`
  return { primary, alternatives, needsContentReview, restSuggested: shouldSuggestRest(data, date) }
}
