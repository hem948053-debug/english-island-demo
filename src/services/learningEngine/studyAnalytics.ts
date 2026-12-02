import type { AppData } from '../../types/app'
import { isLocalDate, localDate } from '../dateService'
import { resolveLearningPolicy } from './learningPolicy'
import { learningStage } from './masteryEngine'
import { mistakePool } from './mistakePool'

/** Count foreground activity in bounded chunks; a reopened tab never earns elapsed idle time. */
export function recordStudySeconds(data: AppData, seconds: number, date = localDate()): AppData {
  if (!data.activeSession || !isLocalDate(date) || !Number.isFinite(seconds) || seconds < 0 || seconds > 30) return data
  const next = structuredClone(data)
  const session = next.activeSession!
  session.studySeconds = (session.studySeconds ?? 0) + seconds
  session.studySecondsByDate ??= {}
  session.studySecondsByDate[date] = (session.studySecondsByDate[date] ?? 0) + seconds
  return next
}

export function studyAnalytics(data: AppData, date: string) {
  const words = data.words.filter(word => data.wordProgress[word.id]?.firstSeenAt || data.wordProgress[word.id]?.firstLearnedAt)
  const errors = new Set(mistakePool(data).map(item => item.wordId))
  const mastered = words.filter(word => learningStage(data.wordProgress[word.id], date, word, resolveLearningPolicy(data, word).gaps) === 'mastered' && !errors.has(word.id)).map(word => word.id)
  const weak = words.filter(word => { const policy = resolveLearningPolicy(data, word); return errors.has(word.id) || policy.gaps.length > 0 || policy.required.some(skill => data.wordProgress[word.id][skill] < 2.5) }).map(word => word.id)
  const completedSessions = Object.values(data.dailyStats).reduce((n, stats) => n + stats.sessionsCompleted, 0)
  const completedSeconds = Object.values(data.dailyStats).reduce((n, stats) => n + (stats.studySeconds ?? stats.studyMinutes * 60), 0)
  const active = data.activeSession
  return { completedSessions, learningSessions: completedSessions + Number(!!active),
    studySeconds: completedSeconds + (active?.studySeconds ?? 0),
    todayStudySeconds: (data.dailyStats[date]?.studySeconds ?? (data.dailyStats[date]?.studyMinutes ?? 0) * 60) + (active?.studySecondsByDate?.[date] ?? 0),
    learnedWords: words.length, masteredWordIds: mastered, weakWordIds: weak, mistakeWordIds: [...errors] }
}
