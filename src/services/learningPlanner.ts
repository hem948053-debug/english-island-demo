// Compatibility facade: target selection lives in the learning engine.
export { planSession } from './learningEngine/sessionPlanner'
export type { SessionRequest, SessionPlan } from './learningEngine/sessionPlanner'

export function emptyDailyStats(date: string) {
  return { date, sessionsCompleted: 0, newWordsLearned: 0, reviewWordsCompleted: 0, questionsCompleted: 0, studyMinutes: 0 }
}
