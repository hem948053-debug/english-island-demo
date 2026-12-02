import type { AppData } from '../types/app'
import { SCHEMA_VERSION } from '../types/app'
import type { LearningSession } from '../types/learning'
import { buildLessonOutlines } from './lessonService'
import { emptyDailyStats } from './learningPlanner'
import { createWordSkillProgress, overallMastery, recordAnswer } from './learningEngine/masteryEngine'
import { primarySkill } from './learningEngine/skillEvidence'
import type { LegacyWordProgress } from '../types/progress'
import { isLocalDate } from './dateService'

export function migrateStorage(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('schemaVersion' in value)) {
    throw new Error('学习数据缺少版本信息')
  }
  if (value.schemaVersion === SCHEMA_VERSION) return value
  if (value.schemaVersion !== 1 && value.schemaVersion !== 2) {
    throw new Error(`不支持的数据版本：${String(value.schemaVersion)}`)
  }
  const legacy = structuredClone(value) as Record<string, unknown>
  const next = legacy as unknown as AppData
  if (!Array.isArray(next.units) || !Array.isArray(next.words) || !next.wordProgress || !next.userProgress
    || !Array.isArray(next.userProgress.completedDays) || !Array.isArray(next.userProgress.completedLessonIds)) throw new Error('旧学习数据结构不完整')
  if (value.schemaVersion === 2) return upgradeSkillModel(next)
  // Keep the existing v1 -> v2 migration intact before applying the skill upgrade.
  next.sessionHistory = []
  next.dailyStats = {}
  next.rewardLedger = { lessonIds: [...next.userProgress.completedLessonIds], reviewKeys: [], eggDates: [...next.userProgress.completedDays] }
  for (const date of next.userProgress.completedDays) {
    next.dailyStats[date] = { ...emptyDailyStats(date), sessionsCompleted: 1,
      newWordsLearned: Object.values(next.wordProgress).filter(progress => progress.firstLearnedAt === date).length }
  }
  if (legacy.dailySession !== undefined) {
    if (typeof legacy.dailySession !== 'object' || legacy.dailySession === null) throw new Error('旧课程进度无效')
    const session = legacy.dailySession as LearningSession
    const unit = next.units.find(item => item.id === session.unitId)
    const lesson = unit && Array.isArray(session.newWordIds) ? buildLessonOutlines(unit).find(item => item.wordIds.some(id => session.newWordIds.includes(id))) : undefined
    session.type = session.newWordIds?.length ? 'lesson' : 'review'
    session.status = session.rewardClaimed || session.stage === 'completed' ? 'completed' : 'active'
    session.startedAt = session.createdAt
    session.lessonId = lesson?.id
    session.firstTimeLessonCompletion = session.type === 'lesson' && !next.rewardLedger.lessonIds.includes(lesson?.id ?? '')
    if (session.status === 'completed') {
      session.completedAt = session.updatedAt
      session.firstTimeLessonCompletion = session.type === 'lesson'
      session.reward = { stars: 3, coins: 20, eggGrowth: 1 }
      next.sessionHistory.push(session)
      next.dailyStats[session.date] = { ...emptyDailyStats(session.date), sessionsCompleted: 1, newWordsLearned: session.newWordIds.length,
        reviewWordsCompleted: session.reviewWordIds?.length ?? 0, questionsCompleted: session.answers?.length ?? 0,
        studyMinutes: Math.max(0, Math.round((Date.parse(session.updatedAt) - Date.parse(session.createdAt)) / 60000)) }
      if (session.rewardClaimed && !next.rewardLedger.eggDates.includes(session.date)) next.rewardLedger.eggDates.push(session.date)
      if (session.rewardClaimed && lesson && !next.rewardLedger.lessonIds.includes(lesson.id)) next.rewardLedger.lessonIds.push(lesson.id)
    } else next.activeSession = session
  }
  delete legacy.dailySession
  return upgradeSkillModel(next)
}

function upgradeSkillModel(next: AppData): AppData {
  if (!Array.isArray(next.sessionHistory)) throw new Error('旧课时历史结构不完整')
  next.schemaVersion = SCHEMA_VERSION
  next.settings.difficultyProfile ??= 'beginner-primary'
  for (const unit of next.units) unit.learningObjectives ??= []
  for (const pattern of next.sentencePatterns) {
    pattern.compatibleWordTypes ??= []
    pattern.difficulty ??= 1
  }
  const histories = [...next.sessionHistory, ...(next.activeSession ? [next.activeSession] : [])]
  for (const session of histories) {
    const attempts = new Map<string, number>()
    for (const answer of session.answers) {
      const question = session.questionPlan.find(item => item.id === answer.questionId)
      const sequence = (attempts.get(answer.questionId) ?? 0) + 1
      attempts.set(answer.questionId, sequence)
      answer.wordId ??= question?.wordId
      answer.questionType ??= question?.type ?? 'image-word'
      answer.skill ??= primarySkill(question ?? { type: answer.questionType })
      answer.attemptNumber ??= session.answers.filter(item => item.questionId === answer.questionId).length === 1 ? Math.max(1, question?.attempts ?? 1) : sequence
      answer.hintUsed ??= false
      answer.evidenceId ??= `${session.id}:${answer.questionId}:${answer.attemptNumber}`
      answer.evidenceSource ??= 'legacy'
    }
  }
  for (const [wordId, stored] of Object.entries(next.wordProgress)) {
    const old = stored as LegacyWordProgress
    let progress = createWordSkillProgress(wordId)
    // Only observed old answers provide evidence. An aggregate score does not prove four skills.
    const observed = histories.flatMap(session => session.answers.map(answer => ({ session, answer })))
      .filter(item => item.answer.wordId === wordId).sort((a, b) => a.answer.answeredAt.localeCompare(b.answer.answeredAt))
    for (const { session, answer } of observed) {
      const question = session.questionPlan.find(item => item.id === answer.questionId)
      if (!question) continue
      // Old versions accounted evidence by session date; do not reinterpret UTC as a local day.
      const date = session.date
      if (!isLocalDate(date) || !Number.isFinite(Date.parse(answer.answeredAt))) continue
      progress = recordAnswer(progress, { evidenceId: answer.evidenceId, wordId, question, correct: answer.correct,
        attemptNumber: answer.attemptNumber, hintUsed: true, date, answeredAt: answer.answeredAt })
    }
    next.wordProgress[wordId] = { ...old, ...progress, legacyMastery: old.mastery, mastery: old.mastery,
      correctCount: old.correctCount, wrongCount: old.wrongCount,
      firstLearnedAt: old.firstLearnedAt ?? progress.firstLearnedAt, lastReviewedAt: old.lastReviewedAt ?? progress.lastReviewedAt,
      nextReviewAt: old.nextReviewAt ?? progress.nextReviewAt, lastWrongAt: old.lastWrongAt ?? progress.lastWrongAt,
      firstSeenAt: old.firstLearnedAt ?? progress.firstSeenAt, successfulDays: [], stage: progress.overallMastery > 0 ? 'recognizing' : 'introduced',
      overallMastery: overallMastery(progress) }
  }
  return next
}
