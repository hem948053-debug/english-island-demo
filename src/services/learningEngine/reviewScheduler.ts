import type { AppData } from '../../types/app'
import type { Skill, WordSkillProgress } from '../../types/progress'
import { addLocalDays } from '../dateService'
import type { Word } from '../../types/content'
import { canPracticeWord, policyMastery, requiredSkillsFor, trainableSkills } from './learningPolicy'
import { hasReviewErrorOn, mistakesForProgress } from './mistakePool'

export const SPACED_INTERVALS = [1, 2, 4, 7, 14, 30] as const

export function updateReviewSchedule(next: WordSkillProgress, current: WordSkillProgress, correct: boolean, independent: boolean, date: string, word?: Word, gaps: Skill[] = []): void {
  const state = structuredClone(current.reviewSchedule ?? { intervalDays: 1, successStreak: 0, lapses: 0 })
  if (!correct) { state.lapses++; state.successStreak = 0; state.intervalDays = 1 }
  else if (!gaps.length && independent && current.nextReviewAt && date >= current.nextReviewAt && state.lastSuccessDate !== date
    && !next.dailySkillEvidence[date]?.failedSkills.length) {
    state.successStreak++
    state.lastSuccessDate = date
    const base = SPACED_INTERVALS[Math.min(state.successStreak, SPACED_INTERVALS.length - 1)]
    state.intervalDays = Math.max(1, Math.floor(base / (1 + Math.min(state.lapses, 4) * 0.25)))
  }
  if (gaps.length || Math.min(...requiredSkillsFor(word).map(skill => next[skill])) < 1.5) { state.successStreak = 0; state.intervalDays = 1 }
  next.reviewSchedule = state
}

export function reviewInterval(overallMastery: number): number {
  if (overallMastery <= 1.5) return 1
  if (overallMastery <= 2.5) return 2
  if (overallMastery <= 3.5) return 3
  if (overallMastery <= 4.2) return 7
  return 14
}

export function nextReviewDate(progress: WordSkillProgress, date: string, word?: Word, gaps: Skill[] = []): string {
  const weakest = Math.min(...requiredSkillsFor(word).map(skill => progress[skill]))
  const failedToday = progress.lastWrongAt === date || !!progress.dailySkillEvidence[date]?.failedSkills.length
  // A strong overall average must never hide an unlearned or recently failed skill.
  const masteryCap = progress.stage === 'mastered' && weakest >= 4.5 ? 30 : reviewInterval(policyMastery(progress, word))
  const interval = gaps.length || failedToday || weakest < 1.5 ? 1 : Math.min(progress.reviewSchedule?.intervalDays ?? masteryCap, masteryCap)
  return addLocalDays(date, interval)
}

export interface ReviewCandidate { wordId: string; weakSkills: Skill[]; reason: 'same-day-error' | 'same-day-weak' | 'due'; nextReviewAt?: string }
export function reviewCandidates(data: AppData, date: string, courseId: string, mode: 'due' | 'same-day' | 'combined' = 'combined'): ReviewCandidate[] {
  const units = new Set(data.units.filter(unit => unit.courseId === courseId && unit.status === 'ready').map(unit => unit.id))
  const result: ReviewCandidate[] = []
  for (const word of data.words) {
    const progress = data.wordProgress[word.id]
    if (!units.has(word.unitId) || !progress?.firstSeenAt && !progress?.firstLearnedAt) continue
    if (!canPracticeWord(data, word)) continue
    const skills = trainableSkills(data, word)
    const sameDayError = hasReviewErrorOn(data, word, date)
    const sameDayWeak = (progress.lastReviewedAt === date || progress.firstSeenAt === date)
      && skills.some(skill => progress[skill] < 1.5)
    const sameDay = sameDayError || sameDayWeak
    const due = !!progress.nextReviewAt && progress.nextReviewAt <= date
    if (!(mode !== 'due' && sameDay || mode !== 'same-day' && due)) continue
    const unresolved = mistakesForProgress(progress)
    const errors = skills.filter(skill => unresolved[skill] && !unresolved[skill]!.resolved)
    const weakSkills = [...new Set([...errors, ...skills.filter(skill => progress[skill] < 2.5)])]
      .sort((a, b) => progress[a] - progress[b])
    result.push({ wordId: word.id, weakSkills, reason: mode !== 'due' && sameDayError ? 'same-day-error'
      : mode !== 'due' && sameDayWeak && !due ? 'same-day-weak' : 'due', nextReviewAt: progress.nextReviewAt })
  }
  return result.sort((a, b) => Number(b.reason === 'same-day-error') - Number(a.reason === 'same-day-error')
    || (a.nextReviewAt ?? date).localeCompare(b.nextReviewAt ?? date)
    || policyMastery(data.wordProgress[a.wordId], data.words.find(word => word.id === a.wordId)) - policyMastery(data.wordProgress[b.wordId], data.words.find(word => word.id === b.wordId))
    || a.wordId.localeCompare(b.wordId))
}
