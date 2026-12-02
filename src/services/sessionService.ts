import type { AppData } from '../types/app'
import { createId } from '../utils/id'
import type { AudioEvidence, LearningSession, LearningStage, Question } from '../types/learning'
import { buildLessonOutlines } from './lessonService'
import { localDate } from './dateService'
import { buildQuestionPlan, canSubmitQuestionAnswer, normalizeQuestionAnswer } from './questionService'
import { completeRetry, scheduleRetry } from './learningEngine/retryEngine'
import { introduceWord, recordAnswer } from './learningEngine/masteryEngine'
import { primarySkill } from './learningEngine/skillEvidence'
import { emptyDailyStats, planSession, type SessionRequest } from './learningPlanner'
import { lessonContentBlockers } from './learningEngine/contentValidator'
import { sessionSkillGains } from './learningEngine/sessionSummary'
import { SKILLS } from './learningEngine/skillEvidence'
import { buildTextbookQuestions } from './learningEngine/textbookQuestions'
import { resolveLearningPolicy } from './learningEngine/learningPolicy'
import { requiresAudioEvidence, validAudioEvidence } from './learningEngine/audioEvidence'

const stageForQuestion = (question: Question): LearningStage => ({
  'listen-image': 'listen', 'listen-word': 'listen', 'image-word': 'imageWord', spell: 'spell', sentence: 'sentence', adventure: 'adventure',
    'chinese-word': 'imageWord', 'missing-letter': 'spell', 'missing-letters': 'spell', 'letter-order': 'spell', 'full-spelling': 'spell', 'sentence-fill': 'sentence', 'sentence-order': 'sentence', 'sentence-listening': 'sentence',
  'textbook-choice': question.textbook?.skill === 'listening' ? 'listen' : question.textbook?.skill === 'spelling' ? 'spell' : 'sentence', 'textbook-order': 'spell',
})[question.type] as LearningStage

export function sessionStageProgress(session: LearningSession): { current: number; total: number } {
  const stages: LearningStage[] = ['learn', 'imageWord', 'listen', 'spell', 'sentence', 'adventure']
  const active = stages.filter(stage => stage === 'learn' ? session.newWordIds.length > 0 : session.questionPlan.some(q => stageForQuestion(q) === stage))
  if (session.stage === 'reward' || session.stage === 'hatch' || session.stage === 'completed') return { current: active.length, total: active.length }
  return { current: Math.max(1, active.indexOf(session.stage) + 1), total: active.length }
}

export function prepareToday(data: AppData, date = localDate(), request: SessionRequest = {}) {
  return planSession(data, date, request)
}

export function beginSession(data: AppData, date = localDate(), request: SessionRequest = {}, unavailableVisualWordIds: string[] = []): AppData {
  if (data.activeSession) return data
  const plan = prepareToday(data, date, request)
  if (!plan) return data
  if (lessonContentBlockers(data, plan.unitId, plan.newWordIds).length) throw new Error('这组内容需要家长先检查，确认后就可以学习啦。')
  const next = structuredClone(data)
  const questionData = unavailableVisualWordIds.length ? { ...next, words: next.words.map(word => unavailableVisualWordIds.includes(word.id) ? { ...word, imageMediaId: undefined } : word) } : next
  const targetMinutes = request.minutes ?? data.settings.studyTargetMinutes ?? 10
  const questionPlan = request.textbookSection ? buildTextbookQuestions(questionData, plan.unitId, request.textbookSection)
    : buildQuestionPlan(questionData, plan.unitId, plan.newWordIds, plan.reviewWordIds, date, targetMinutes)
  if (!questionPlan.length) return data
  const timestamp = new Date().toISOString()
  next.activeSession = {
    textbookSection: request.textbookSection,
    targetMinutes,
    studySeconds: 0, studySecondsByDate: {},
    id: createId(), date, courseId: plan.courseId, unitId: plan.unitId,
    type: plan.type, status: 'active', startedAt: timestamp, lessonId: plan.lessonId,
    firstTimeLessonCompletion: plan.type === 'lesson' && !!plan.lessonId && !data.rewardLedger.lessonIds.includes(plan.lessonId)
      && buildLessonOutlines(next.units.find(unit => unit.id === plan.unitId)!).find(lesson => lesson.id === plan.lessonId)!.wordIds
        .every(id => plan.newWordIds.includes(id) || next.wordProgress[id]?.firstSeenAt || next.wordProgress[id]?.firstLearnedAt),
    newWordIds: plan.newWordIds, reviewWordIds: plan.reviewWordIds,
    startingSkills: Object.fromEntries([...plan.newWordIds, ...plan.reviewWordIds].map(id => [id, Object.fromEntries(SKILLS.map(skill => [skill, data.wordProgress[id]?.[skill] ?? 0]))])) as NonNullable<LearningSession['startingSkills']>,
    unavailableVisualWordIds,
    stage: plan.newWordIds.length ? 'learn' : questionPlan[0] ? stageForQuestion(questionPlan[0]) : 'adventure',
    questionPlan, currentQuestionIndex: 0, currentQuestionId: questionPlan[0]?.id, answers: [], correctCount: 0, wrongCount: 0,
    rewardClaimed: false, learnIndex: 0, autoPlayedWordIds: [], autoPlayedQuestionIds: [], autoPlayedFeedbackIds: [], retryQueue: [], retryAddedQuestionIds: [], retryDeferrals: [], createdAt: timestamp, updatedAt: timestamp,
  }
  return next
}

export const beginToday = beginSession

export function markWordAutoPlayed(data: AppData, wordId: string): AppData {
  const session = data.activeSession
  if (!session || session.stage !== 'learn' || session.newWordIds[session.learnIndex ?? 0] !== wordId
    || session.autoPlayedWordIds?.includes(wordId)) return data
  const next = structuredClone(data)
  next.activeSession!.autoPlayedWordIds = [...(session.autoPlayedWordIds ?? []), wordId]
  next.activeSession!.updatedAt = new Date().toISOString()
  return next
}

export function advanceLearn(data: AppData, date = localDate()): AppData {
  const next = structuredClone(data)
  const session = next.activeSession
  if (!session || session.stage !== 'learn') return data
  const wordId = session.newWordIds[session.learnIndex ?? 0]
  if (wordId) {
    next.wordProgress[wordId] = introduceWord(next.wordProgress[wordId], wordId, date)
  }
  session.learnIndex = (session.learnIndex ?? 0) + 1
  if (session.learnIndex >= session.newWordIds.length) { session.stage = session.questionPlan[0] ? stageForQuestion(session.questionPlan[0]) : 'reward'; session.currentQuestionId = session.questionPlan[0]?.id }
  session.updatedAt = new Date().toISOString()
  return next
}

export function answerCurrent(data: AppData, answer: string, options: AnswerOptions = {}): { data: AppData; correct: boolean } {
  const session = data.activeSession
  if (!session || !['listen', 'imageWord', 'spell', 'sentence', 'adventure'].includes(session.stage)) throw new Error('当前没有可回答的题目')
  const question = session.questionPlan[session.currentQuestionIndex]
  if (!question || stageForQuestion(question) !== session.stage) throw new Error('题目进度异常')
  const correct = answer === question.correctAnswer
  const next = structuredClone(data)
  const active = next.activeSession!
  const current = active.questionPlan[active.currentQuestionIndex]
  current.attempts = (current.attempts ?? 0) + 1
  recordSessionAnswer(next, active, current, answer, correct, options)
  if (correct) active.correctCount++
  else active.wrongCount++
  if (correct) {
    active.currentQuestionIndex++
    const upcoming = active.questionPlan[active.currentQuestionIndex]
    active.stage = upcoming ? stageForQuestion(upcoming) : 'reward'
    active.currentQuestionId = upcoming?.id
  }
  active.updatedAt = new Date().toISOString()
  return { data: next, correct }
}

export function markQuestionAutoPlayed(data: AppData, questionId: string): AppData {
  const session = data.activeSession
  if (!session || session.questionPlan[session.currentQuestionIndex]?.id !== questionId
    || session.autoPlayedQuestionIds?.includes(questionId)) return data
  const next = structuredClone(data)
  next.activeSession!.autoPlayedQuestionIds = [...(session.autoPlayedQuestionIds ?? []), questionId]
  next.activeSession!.updatedAt = new Date().toISOString()
  return next
}

export function markFeedbackAutoPlayed(data: AppData, questionId: string): AppData {
  const session = data.activeSession
  if (!session || session.questionFeedback !== 'correct' || session.questionPlan[session.currentQuestionIndex]?.id !== questionId
    || session.autoPlayedFeedbackIds?.includes(questionId)) return data
  const next = structuredClone(data)
  next.activeSession!.autoPlayedFeedbackIds = [...(session.autoPlayedFeedbackIds ?? []), questionId]
  next.activeSession!.updatedAt = new Date().toISOString()
  return next
}

export interface AnswerOptions { hintUsed?: boolean; responseTimeMs?: number; date?: string; audioEvidence?: AudioEvidence }

export function recordQuestionAudio(data: AppData, sessionId: string, questionId: string, audio: AudioEvidence): AppData {
  const active = data.activeSession
  if (active?.id !== sessionId || active.questionPlan[active.currentQuestionIndex]?.id !== questionId || active.questionFeedback && active.questionFeedback !== 'retry') return data
  const next = structuredClone(data)
  next.activeSession!.audioEvidence ??= {}
  const attempts = next.activeSession!.audioEvidence![questionId] ?? []
  const receipt = { ...audio, sessionId, questionId }
  const index = attempts.findIndex(item => item.id === receipt.id)
  if (index < 0) attempts.push(receipt); else attempts[index] = receipt
  // Keep the last completed proof through repeated interrupted replays, without unbounded growth.
  const lastCompleted = [...attempts].reverse().find(item => item.status === 'completed')
  const recent = attempts.slice(-8)
  next.activeSession!.audioEvidence![questionId] = lastCompleted && !recent.includes(lastCompleted) ? [lastCompleted, ...recent] : recent
  return next
}

function recordSessionAnswer(data: AppData, session: LearningSession, question: Question, answer: string, correct: boolean, options: AnswerOptions = {}) {
  const answeredAt = new Date().toISOString()
  const attemptNumber = question.attempts ?? 1
  if (options.hintUsed) question.hintUsed = true
  const hintUsed = !!question.hintUsed || question.type === 'sentence' && question.variant === 'order'
    && (question.sentenceScaffold === undefined || question.sentenceScaffold === 'bilingual' || attemptNumber > 1)
  if (options.responseTimeMs !== undefined && (!Number.isFinite(options.responseTimeMs) || options.responseTimeMs < 0)) throw new Error('答题时间无效')
  const evidenceId = `${session.id}:${question.id}:${attemptNumber}`
  const text = question.audioText ?? data.words.find(word => word.id === question.wordId)?.english
  const audioEvidence = options.audioEvidence ?? [...(session.audioEvidence?.[question.id] ?? [])].reverse().find(audio => validAudioEvidence(audio, question.id, text, session.id))
  const verified = !requiresAudioEvidence(question) || data.settings.soundEnabled && validAudioEvidence(audioEvidence, question.id, text, session.id)
  session.answers.push({ questionId: question.id, wordId: question.wordId, questionType: question.type, skill: primarySkill(question),
    audioEvidence: verified && validAudioEvidence(audioEvidence, question.id, text, session.id) ? audioEvidence : undefined, evidenceStatus: verified ? 'verified' : 'unverified-audio',
    correct, answer, attemptNumber, hintUsed, answeredAt, responseTimeMs: options.responseTimeMs, evidenceId, evidenceSource: 'recorded' })
  if (question.wordId) data.wordProgress[question.wordId] = recordAnswer(data.wordProgress[question.wordId], {
    word: data.words.find(word => word.id === question.wordId),
    policy: data.words.find(word => word.id === question.wordId) ? resolveLearningPolicy(data, data.words.find(word => word.id === question.wordId)!) : undefined,
    evidenceId, wordId: question.wordId, question, correct, attemptNumber, hintUsed,
    audioEvidence: verified ? audioEvidence : undefined, soundEnabled: data.settings.soundEnabled,
    date: options.date ?? localDate(), answeredAt, responseTimeMs: options.responseTimeMs })
}

export function submitQuestionAnswer(data: AppData, answer: string, options: AnswerOptions = {}): { data: AppData; feedback: 'correct' | 'retry' | 'reveal' } {
  const session = data.activeSession
  const question = session?.questionPlan[session.currentQuestionIndex]
  if (!session || !question || session.stage === 'learn' || session.questionFeedback) throw new Error('当前题目无法提交')
  if (!canSubmitQuestionAnswer(question, answer)) throw new Error('请先完成答案')
  answer = normalizeQuestionAnswer(question, answer)
  const next = structuredClone(data)
  const active = next.activeSession!
  const current = active.questionPlan[active.currentQuestionIndex]
  current.attempts = (current.attempts ?? 0) + 1
  const correct = answer === current.correctAnswer
  const feedback = correct ? 'correct' : current.attempts === 1 ? 'retry' : 'reveal'
  active.questionFeedback = feedback
  active.selectedAnswer = answer
  recordSessionAnswer(next, active, current, answer, correct, options)
  // The restored Chinese clue remains visible after retry and survives a refresh.
  if (feedback === 'retry' && (current.type === 'sentence' && current.variant === 'order' || current.type === 'full-spelling' || current.type === 'letter-order' || current.type === 'missing-letters')) current.hintUsed = true
  if (feedback !== 'retry') {
    if (correct) active.correctCount++
    else active.wrongCount++
    completeRetry(active, current.id, correct)
    if (feedback === 'reveal') {
      const unavailable = new Set(active.unavailableVisualWordIds ?? [])
      const retryData = unavailable.size ? { ...next, words: next.words.map(word => unavailable.has(word.id) ? { ...word, imageMediaId: undefined } : word) } : next
      next.activeSession = scheduleRetry(retryData, active, current).session
    }
  }
  next.activeSession!.updatedAt = new Date().toISOString()
  return { data: next, feedback }
}

export function retryQuestion(data: AppData): AppData {
  if (data.activeSession?.questionFeedback !== 'retry') return data
  const next = structuredClone(data)
  next.activeSession!.questionFeedback = undefined
  next.activeSession!.selectedAnswer = undefined
  next.activeSession!.updatedAt = new Date().toISOString()
  return next
}

export function continueQuestion(data: AppData): AppData {
  const session = data.activeSession
  if (!session || !['correct', 'reveal'].includes(session.questionFeedback ?? '')) return data
  const next = structuredClone(data)
  const active = next.activeSession!
  active.questionFeedback = undefined
  active.selectedAnswer = undefined
  active.currentQuestionIndex++
  const upcoming = active.questionPlan[active.currentQuestionIndex]
  active.currentQuestionId = upcoming?.id
  active.stage = upcoming ? stageForQuestion(upcoming) : 'reward'
  active.updatedAt = new Date().toISOString()
  return next
}

export function sessionReward(data: AppData, session: LearningSession, date = localDate()) {
  if (session.reward) return session.reward
  const first = lessonFinished(data, session) && !!session.lessonId && !data.rewardLedger.lessonIds.includes(session.lessonId)
  const key = `${date}:${[...new Set([...session.newWordIds, ...session.reviewWordIds])].sort().join('|')}`
  const reviewEligible = !data.rewardLedger.reviewKeys.includes(key) && data.rewardLedger.reviewKeys.filter(item => item.startsWith(`${date}:`)).length < 3
  return { stars: first ? 3 : reviewEligible ? 1 : 0, coins: first ? 20 : reviewEligible ? 5 : 0,
    eggGrowth: data.petState.egg.status === 'growing' && !data.rewardLedger.eggDates.includes(date) ? 1 : 0 }
}

function lessonFinished(data: AppData, session: LearningSession): boolean {
  const unit = data.units.find(item => item.id === session.unitId)
  const lesson = unit && buildLessonOutlines(unit).find(item => item.id === session.lessonId)
  return session.type === 'lesson' && !!lesson && lesson.wordIds.every(id => data.wordProgress[id]?.firstSeenAt || data.wordProgress[id]?.firstLearnedAt)
}

export function claimReward(data: AppData, date = localDate()): AppData {
  const session = data.activeSession
  if (!session || session.stage !== 'reward' || session.rewardClaimed || session.currentQuestionIndex < session.questionPlan.length) throw new Error('这节课的奖励还不能领取')
  const next = structuredClone(data)
  const active = next.activeSession!
  active.rewardClaimed = true
  active.skillGains = sessionSkillGains(next, active)
  active.reward = sessionReward(next, active, date)
  active.firstTimeLessonCompletion = lessonFinished(next, active) && !!active.lessonId && !next.rewardLedger.lessonIds.includes(active.lessonId)
  next.userProgress.coins += active.reward.coins
  next.userProgress.stars += active.reward.stars
  if (active.firstTimeLessonCompletion && active.lessonId) next.rewardLedger.lessonIds.push(active.lessonId)
  else if (active.reward.coins > 0) next.rewardLedger.reviewKeys.push(`${date}:${[...new Set([...active.newWordIds, ...active.reviewWordIds])].sort().join('|')}`)
  if (!next.userProgress.completedDays.includes(date)) next.userProgress.completedDays.push(date)
  const unit = next.units.find(item => item.id === active.unitId)
  if (unit && active.type === 'lesson') {
    const lessons = buildLessonOutlines(unit)
    if (lessonFinished(next, active) && active.lessonId && !next.userProgress.completedLessonIds.includes(active.lessonId)) next.userProgress.completedLessonIds.push(active.lessonId)
    if (lessons.length > 0 && lessons.every(lesson => next.userProgress.completedLessonIds.includes(lesson.id))) {
      if (!next.userProgress.completedUnitIds.includes(unit.id)) next.userProgress.completedUnitIds.push(unit.id)
      const course = next.courses.find(item => item.id === unit.courseId)
      const following = course?.unitIds.find(id => !next.userProgress.completedUnitIds.includes(id) && next.units.find(item => item.id === id)?.status === 'ready')
      if (following) next.userProgress.activeUnitId = following
    }
  }
  if (active.reward.eggGrowth > 0) {
    next.rewardLedger.eggDates.push(date)
    next.petState.egg.progress = Math.min(next.petState.egg.target, next.petState.egg.progress + 1)
    if (next.petState.egg.progress >= next.petState.egg.target) next.petState.egg.status = 'ready'
  }
  active.stage = next.petState.egg.status === 'ready' ? 'hatch' : 'completed'
  active.status = 'completed'
  active.completedAt = active.updatedAt = new Date().toISOString()
  const stats = next.dailyStats[date] ?? emptyDailyStats(date)
  stats.sessionsCompleted++
  stats.newWordsLearned += active.newWordIds.length
  stats.reviewWordsCompleted += active.reviewWordIds.length
  stats.questionsCompleted += new Set(active.answers.map(answer => answer.questionId)).size
  if (active.studySecondsByDate) {
    for (const [day, seconds] of Object.entries(active.studySecondsByDate)) {
      const dayStats = day === date ? stats : next.dailyStats[day] ?? emptyDailyStats(day)
      dayStats.studySeconds = (dayStats.studySeconds ?? dayStats.studyMinutes * 60) + seconds
      dayStats.studyMinutes = dayStats.studySeconds / 60
      next.dailyStats[day] = dayStats
    }
  } else stats.studyMinutes += Math.max(0, Math.round((Date.parse(active.completedAt) - Date.parse(active.startedAt)) / 60000))
  next.dailyStats[date] = stats
  next.sessionHistory.push(active)
  delete next.activeSession
  return next
}

export function hatchPet(data: AppData): AppData {
  if (!data.sessionHistory.at(-1)?.rewardClaimed || data.petState.egg.status !== 'ready') throw new Error('宠物蛋还没有准备好')
  const next = structuredClone(data)
  next.petState.egg.status = 'hatched'
  if (!next.petState.unlockedPetIds.includes('xiaobai')) next.petState.unlockedPetIds.push('xiaobai')
  next.petState.activePetId = 'xiaobai'
  next.sessionHistory.at(-1)!.stage = 'completed'
  next.sessionHistory.at(-1)!.updatedAt = new Date().toISOString()
  return next
}
