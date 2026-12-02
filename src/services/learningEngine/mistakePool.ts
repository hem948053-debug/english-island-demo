import type { AppData } from '../../types/app'
import type { MistakeRecord, Skill, WordSkillProgress } from '../../types/progress'
import { SKILLS } from './skillEvidence'
import { requiredSkillsFor, trainableSkills } from './learningPolicy'
import type { Word } from '../../types/content'

/** Old schema-3 errors remain usable without rewriting textbook or progress on load. */
export function mistakesForProgress(progress: WordSkillProgress): Partial<Record<Skill, MistakeRecord>> {
  const result = structuredClone(progress.mistakes ?? {})
  for (const skill of SKILLS) {
    if (result[skill]) continue
    const errors = progress.recentErrors.filter(error => error.skill === skill)
    if (!errors.length) continue
    result[skill] = { errorCount: errors.length, lastWrongAt: errors.map(error => error.date).sort().at(-1)!,
      successfulReviewDays: [], resolved: false }
  }
  return result
}

/** Read-only view for automatic practice. Historical errors remain in the stored progress. */
export function reviewErrorEvidence(data: AppData, word: Word) {
  const progress = data.wordProgress[word.id]
  const skills = trainableSkills(data, word)
  const mistakes = progress ? mistakesForProgress(progress) : {}
  const active = skills.flatMap(skill => mistakes[skill] ? [mistakes[skill]!] : [])
  const dates = new Set(active.map(item => item.lastWrongAt))
  for (const error of progress?.recentErrors ?? []) if (skills.includes(error.skill)) dates.add(error.date)
  for (const [date, day] of Object.entries(progress?.dailySkillEvidence ?? {})) {
    if (day.failedSkills.some(skill => skills.includes(skill))) dates.add(date)
  }
  // Aggregate-only legacy dates have no skill attribution. Preserve the old default course behavior,
  // but never guess that an unknown historical error belongs to a partially exempt/available skill set.
  if (skills.length === SKILLS.length && progress?.lastWrongAt) dates.add(progress.lastWrongAt)
  return { dates: [...dates], unresolvedErrorCount: active.filter(item => !item.resolved).reduce((sum, item) => sum + item.errorCount, 0) }
}

export function hasReviewErrorOn(data: AppData, word: Word, date: string): boolean {
  return reviewErrorEvidence(data, word).dates.includes(date)
}

export function recordMistakeEvidence(progress: WordSkillProgress, skills: Skill[], correct: boolean, independent: boolean, date: string): void {
  const mistakes = mistakesForProgress(progress)
  for (const skill of skills) {
    const prior = mistakes[skill]
    if (!correct) {
      mistakes[skill] = { errorCount: (prior?.errorCount ?? 0) + 1, lastWrongAt: date,
        successfulReviewDays: [], resolved: false }
    } else if (prior && independent && date > prior.lastWrongAt && !prior.successfulReviewDays.includes(date)) {
      prior.successfulReviewDays.push(date)
      prior.successfulReviewDays.sort()
      prior.resolved = prior.successfulReviewDays.length >= 2
    }
  }
  progress.mistakes = mistakes
}

export interface MistakePoolItem { wordId: string; skill: Skill; errorCount: number; lastWrongAt: string; nextReviewAt?: string; trainable: boolean }
export function mistakePool(data: AppData, courseId?: string): MistakePoolItem[] {
  const units = new Set(data.units.filter(unit => unit.status === 'ready' && (!courseId || unit.courseId === courseId)).map(unit => unit.id))
  return data.words.flatMap(word => {
    const progress = data.wordProgress[word.id]
    if (!units.has(word.unitId) || !progress) return []
    const errors = mistakesForProgress(progress)
    return requiredSkillsFor(word).flatMap(skill => errors[skill] && !errors[skill]!.resolved
      ? [{ wordId: word.id, skill, errorCount: errors[skill]!.errorCount, lastWrongAt: errors[skill]!.lastWrongAt, nextReviewAt: progress.nextReviewAt, trainable: trainableSkills(data, word).includes(skill) }] : [])
  }).sort((a, b) => b.errorCount - a.errorCount || a.lastWrongAt.localeCompare(b.lastWrongAt) || a.wordId.localeCompare(b.wordId))
}
