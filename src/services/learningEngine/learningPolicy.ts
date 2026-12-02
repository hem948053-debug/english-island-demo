import type { AppData } from '../../types/app'
import type { LearningPolicy, Word } from '../../types/content'
import type { Skill, WordSkillProgress } from '../../types/progress'
import type { Question } from '../../types/learning'
import { buildWordQuestion, EXERCISE_TYPES, exerciseType } from './questionFactory'
import { primarySkill, SKILLS, skillWeights } from './skillEvidence'
import { buildTextbookQuestions } from './textbookQuestions'

export const MASTERY_WEIGHTS: Record<Skill, number> = { meaning: 0.3, listening: 0.3, spelling: 0.2, sentence: 0.2 }
export function validLearningPolicy(value: unknown): value is LearningPolicy {
  if (!value || typeof value !== 'object') return false
  const policy = value as LearningPolicy
  return Array.isArray(policy.requiredSkills) && policy.requiredSkills.length > 0 && new Set(policy.requiredSkills).size === policy.requiredSkills.length
    && policy.requiredSkills.every(skill => SKILLS.includes(skill)) && !!policy.exemptions && typeof policy.exemptions === 'object'
    && Object.entries(policy.exemptions).every(([skill, reason]) => SKILLS.includes(skill as Skill) && !policy.requiredSkills.includes(skill as Skill) && typeof reason === 'string' && !!reason.trim())
    && SKILLS.every(skill => policy.requiredSkills.includes(skill) || typeof policy.exemptions[skill] === 'string' && !!policy.exemptions[skill]!.trim())
    && typeof policy.rationale === 'string' && !!policy.rationale.trim() && typeof policy.confirmedAt === 'string' && Number.isFinite(Date.parse(policy.confirmedAt))
}
export const requiredSkillsFor = (word?: Word): Skill[] => word?.learningPolicy?.requiredSkills ?? SKILLS
/** Raw four scores and raw overallMastery stay unchanged; this display average normalizes existing weights only. */
export function policyMastery(progress: Pick<WordSkillProgress, Skill>, word?: Word): number {
  const required = requiredSkillsFor(word)
  return Math.round(required.reduce((sum, skill) => sum + progress[skill] * MASTERY_WEIGHTS[skill], 0)
    / required.reduce((sum, skill) => sum + MASTERY_WEIGHTS[skill], 0) * 10000) / 10000
}
export function resolveLearningPolicy(data: AppData, word: Word) {
  const required = requiredSkillsFor(word)
  const questions = EXERCISE_TYPES.flatMap(type => buildWordQuestion(data, word, type, 0, 'policy') ?? [])
  const fixed = (['vocabulary', 'communication', 'letters'] as const).flatMap(section => buildTextbookQuestions(data, word.unitId, section)).filter(question => question.wordId === word.id)
  const available = [...questions, ...fixed].filter(question => required.includes(primarySkill(question)))
  const availableBySkill = Object.fromEntries(SKILLS.map(skill => [skill, [...new Set(available.filter(question => skillWeights(question)[skill] !== undefined).map(exerciseType))]])) as Record<Skill, string[]>
  const progress = data.wordProgress[word.id]
  const states = Object.fromEntries(SKILLS.map(skill => [skill, !required.includes(skill) ? 'not-applicable'
    : !availableBySkill[skill].length ? 'content-gap'
      : progress?.testedSkills?.includes(skill) || progress && Object.values(progress.dailySkillEvidence).some(day => day.gain[skill] > 0 || day.loss[skill] > 0) ? 'tested'
        : progress && progress[skill] > 0 ? 'legacy-unknown' : 'untested'])) as Record<Skill, 'not-applicable' | 'content-gap' | 'tested' | 'legacy-unknown' | 'untested'>
  return { required, availableBySkill, states, questions: available, exemptions: word.learningPolicy?.exemptions ?? {},
    gaps: required.filter(skill => !availableBySkill[skill].length),
    rationale: word.learningPolicy?.rationale ?? '沿用普通词四维教学要求；缺少题型不会自动豁免' }
}
export function trainableSkills(data: AppData, word: Word): Skill[] {
  const policy = resolveLearningPolicy(data, word)
  return policy.required.filter(skill => policy.availableBySkill[skill].length)
}
export function canPracticeWord(data: AppData, word: Word): boolean {
  const policy = resolveLearningPolicy(data, word), progress = data.wordProgress[word.id]
  const usable = policy.required.filter(skill => policy.availableBySkill[skill].length)
  return usable.length > 0 && (!policy.gaps.length || !progress || usable.some(skill => progress[skill] < 2.5 || progress.mistakes?.[skill] && !progress.mistakes[skill]!.resolved))
}
export const policyAllowsQuestion = (word: Word, question: Question) => requiredSkillsFor(word).includes(primarySkill(question))
