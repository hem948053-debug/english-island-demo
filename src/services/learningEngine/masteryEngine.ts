import type { AudioEvidence, Question } from '../../types/learning'
import { requiresAudioEvidence, validAudioEvidence } from './audioEvidence'
import type { DailySkillEvidence, Skill, WordLearningStage, WordSkillProgress } from '../../types/progress'
import { addLocalDays, isLocalDate } from '../dateService'
import { nextReviewDate } from './reviewScheduler'
import { SKILLS, skillWeights } from './skillEvidence'
import { mistakesForProgress, recordMistakeEvidence } from './mistakePool'
import { updateReviewSchedule } from './reviewScheduler'
import type { Word } from '../../types/content'
import { policyMastery, requiredSkillsFor, resolveLearningPolicy } from './learningPolicy'

const rounded = (value: number) => Math.round(value * 10000) / 10000
const zeroSkills = (): Record<Skill, number> => ({ meaning: 0, listening: 0, spelling: 0, sentence: 0 })
export const MAX_DAILY_SKILL_GAIN = 1.5
export const MAX_DAILY_SKILL_LOSS = 1

export function createWordSkillProgress(wordId: string): WordSkillProgress {
  return { wordId, ...zeroSkills(), overallMastery: 0, mastery: 0, correctCount: 0, wrongCount: 0, successfulDays: [], recentErrors: [], stage: 'introduced', dailySkillEvidence: {}, processedEvidenceIds: [] }
}

export function overallMastery(progress: Pick<WordSkillProgress, Skill>): number {
  return rounded(progress.meaning * 0.3 + progress.listening * 0.3 + progress.spelling * 0.2 + progress.sentence * 0.2)
}

export function learningStage(progress: WordSkillProgress, date: string, word?: Word, gaps: Skill[] = []): WordLearningStage {
  const required = requiredSkillsFor(word)
  if (!gaps.length && policyMastery(progress, word) >= 4 && required.every(skill => progress[skill] >= 3)
    && (!word?.learningPolicy || required.every(skill => progress.testedSkills?.includes(skill) || Object.values(progress.dailySkillEvidence).some(day => day.gain[skill] > 0 || day.loss[skill] > 0)))
    && progress.successfulDays.length >= 3 && progress.lastWrongAt !== date && required.every(skill => !mistakesForProgress(progress)[skill] || mistakesForProgress(progress)[skill]!.resolved)) return 'mastered'
  const recognition = required.filter(skill => skill === 'meaning' || skill === 'listening')
  const anchors = recognition.length ? recognition : required
  if (anchors.every(skill => progress[skill] >= 3.5)) return 'producing'
  if (anchors.every(skill => progress[skill] >= 2.5)) return 'recalling'
  if (required.some(skill => progress[skill] > 0)) return 'recognizing'
  return 'introduced'
}

export function introduceWord(progress: WordSkillProgress | undefined, wordId: string, date: string): WordSkillProgress {
  if (!wordId.trim() || !isLocalDate(date) || progress && progress.wordId !== wordId) throw new Error('单词接触记录无效')
  return { ...(progress ?? createWordSkillProgress(wordId)), firstSeenAt: progress?.firstSeenAt ?? date,
    firstLearnedAt: progress?.firstLearnedAt ?? date, nextReviewAt: progress?.nextReviewAt ?? addLocalDays(date, 1) }
}

export interface AnswerEvidence {
  audioEvidence?: AudioEvidence
  soundEnabled?: boolean
  word?: Word
  policy?: ReturnType<typeof resolveLearningPolicy>
  evidenceId: string
  wordId: string
  question: Pick<Question, 'id' | 'type' | 'variant' | 'textbook' | 'audioText' | 'sentenceScaffold'>
  correct: boolean
  attemptNumber: number
  hintUsed: boolean
  date: string
  answeredAt: string
  responseTimeMs?: number
}

export function recordAnswer(progress: WordSkillProgress | undefined, evidence: AnswerEvidence): WordSkillProgress {
  if (!evidence.evidenceId.trim() || !evidence.wordId.trim() || !evidence.question.id.trim()
    || !Number.isInteger(evidence.attemptNumber) || evidence.attemptNumber < 1 || !isLocalDate(evidence.date)
    || !Number.isFinite(Date.parse(evidence.answeredAt))
    || evidence.responseTimeMs !== undefined && (!Number.isFinite(evidence.responseTimeMs) || evidence.responseTimeMs < 0)) throw new Error('能力证据无效')
  const current = progress ?? createWordSkillProgress(evidence.wordId)
  if (current.wordId !== evidence.wordId) throw new Error('单词与能力记录不一致')
  if (current.processedEvidenceIds.includes(evidence.evidenceId)) return current
  const next = structuredClone(current)
  if (requiresAudioEvidence(evidence.question) && (evidence.soundEnabled === false || !validAudioEvidence(evidence.audioEvidence, evidence.question.id,
    evidence.question.audioText ?? evidence.word?.english))) {
    // Answer attempts remain in Session; missing auditory stimulus is not learning evidence, nor an error penalty.
    next.processedEvidenceIds.push(evidence.evidenceId)
    return next
  }
  const required = evidence.policy?.required ?? requiredSkillsFor(evidence.word)
  const weights = Object.fromEntries(Object.entries(skillWeights(evidence.question)).filter(([skill]) => required.includes(skill as Skill))) as Partial<Record<Skill, number>>
  if (!Object.keys(weights).length) { next.processedEvidenceIds.push(evidence.evidenceId); return next }
  next.testedSkills = [...new Set([...(next.testedSkills ?? []), ...Object.keys(weights) as Skill[]])]
  recordMistakeEvidence(next, Object.keys(weights) as Skill[], evidence.correct,
    evidence.attemptNumber === 1 && !evidence.hintUsed, evidence.date)
  const daily: DailySkillEvidence = next.dailySkillEvidence[evidence.date] ?? { gain: zeroSkills(), loss: zeroSkills(), failedSkills: [] }
  const factor = (evidence.attemptNumber > 1 ? 0.4 : 1) * (evidence.hintUsed ? 0.6 : 1)
  for (const skill of SKILLS) {
    if (weights[skill] === undefined) continue
    const requested = evidence.correct ? weights[skill]! * factor : evidence.attemptNumber === 1 ? -0.2 : -0.35
    const available = evidence.correct ? MAX_DAILY_SKILL_GAIN - daily.gain[skill] : MAX_DAILY_SKILL_LOSS - daily.loss[skill]
    const delta = Math.sign(requested) * Math.min(Math.abs(requested), Math.max(0, available))
    const before = next[skill]
    next[skill] = rounded(Math.min(5, Math.max(0, before + delta)))
    // Saturated scores still consume the requested budget: losses cannot reopen daily gains.
    if (evidence.correct) daily.gain[skill] = rounded(daily.gain[skill] + Math.max(0, delta))
    else {
      daily.loss[skill] = rounded(daily.loss[skill] + Math.max(0, -delta))
      if (!daily.failedSkills.includes(skill)) daily.failedSkills.push(skill)
      next.recentErrors.push({ evidenceId: evidence.evidenceId, questionId: evidence.question.id, skill, date: evidence.date,
        attemptNumber: evidence.attemptNumber, hintUsed: evidence.hintUsed, answeredAt: evidence.answeredAt })
    }
  }
  next.dailySkillEvidence[evidence.date] = daily
  next.processedEvidenceIds.push(evidence.evidenceId)
  next.firstSeenAt ??= evidence.date
  next.firstLearnedAt ??= evidence.date
  next.lastReviewedAt = evidence.date
  if (evidence.correct) next.correctCount++
  else { next.wrongCount++; next.lastWrongAt = evidence.date; next.successfulDays = next.successfulDays.filter(date => date !== evidence.date) }
  if (evidence.correct && evidence.attemptNumber === 1 && !evidence.hintUsed && daily.failedSkills.length === 0 && !next.successfulDays.includes(evidence.date)) {
    next.successfulDays.push(evidence.date); next.successfulDays.sort()
  }
  next.recentErrors = next.recentErrors.slice(-30)
  next.overallMastery = overallMastery(next)
  next.stage = learningStage(next, evidence.date, evidence.word, evidence.policy?.gaps)
  // This alias keeps the current wordbook working until Phase 10; it cannot award five stars in one day.
  const cap = next.successfulDays.length < 2 ? 3.99 : 4.99
  next.mastery = next.stage === 'mastered' ? 5 : Math.min(cap, policyMastery(next, evidence.word))
  updateReviewSchedule(next, current, evidence.correct, evidence.attemptNumber === 1 && !evidence.hintUsed, evidence.date, evidence.word, evidence.policy?.gaps)
  next.nextReviewAt = nextReviewDate(next, evidence.date, evidence.word, evidence.policy?.gaps)
  if (evidence.correct && current.reviewSchedule && current.nextReviewAt && evidence.date < current.nextReviewAt
    && !daily.failedSkills.length) next.nextReviewAt = current.nextReviewAt
  return next
}
