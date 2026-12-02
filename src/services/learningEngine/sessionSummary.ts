import type { AppData } from '../../types/app'
import type { LearningSession } from '../../types/learning'
import type { Skill } from '../../types/progress'
import { learningStage } from './masteryEngine'
import { SKILLS } from './skillEvidence'
import { policyMastery, requiredSkillsFor, resolveLearningPolicy } from './learningPolicy'

export const skillLabels: Record<Skill, string> = { meaning: '理解单词', listening: '听英语', spelling: '拼写单词', sentence: '理解句子' }
export function wordStars(data: AppData, wordId: string, date: string): number {
  const progress = data.wordProgress[wordId]
  const word = data.words.find(item => item.id === wordId)
  if (!word) return 0
  const policy = resolveLearningPolicy(data, word)
  if (!progress || !(progress.firstSeenAt || progress.firstLearnedAt || SKILLS.some(skill => progress[skill] > 0))) return 0
  if (learningStage(progress, date, word, policy.gaps) === 'mastered') return 5
  if (!policy.gaps.length && progress.successfulDays.length >= 2 && policyMastery(progress, word) >= 3.5 && policy.required.every(skill => progress[skill] >= 2.5)) return 4
  const recognition = policy.required.filter(skill => skill === 'meaning' || skill === 'listening')
  const anchors = recognition.length ? recognition : policy.required
  if (anchors.every(skill => progress[skill] >= 2.5)) return 3
  const initial = { meaning: 0.45, listening: 0.55, spelling: 0.65, sentence: 0.65 }
  if (anchors.every(skill => progress[skill] >= initial[skill])) return 2
  return 1
}
export function sessionSkillGains(data: AppData, session: LearningSession): Record<Skill, number> {
  const gains = { meaning: 0, listening: 0, spelling: 0, sentence: 0 }
  for (const [id, baseline] of Object.entries(session.startingSkills ?? {})) for (const skill of SKILLS) {
    if (!requiredSkillsFor(data.words.find(word => word.id === id)).includes(skill)) continue
    gains[skill] += Math.max(0, (data.wordProgress[id]?.[skill] ?? 0) - baseline[skill])
  }
  return gains
}
export function sessionSummary(data: AppData, session: LearningSession, date: string) {
  const ids = [...new Set([...session.newWordIds, ...session.reviewWordIds])]
  const weak = ids.filter(id => {
    const progress = data.wordProgress[id]
    const word = data.words.find(item => item.id === id)
    const policy = word ? resolveLearningPolicy(data, word) : undefined
    return !progress || !policy || policy.gaps.length > 0 || progress.lastWrongAt === date || policy.required.some(skill => progress[skill] < 2.5)
      || session.answers.some(answer => !answer.correct && (answer.wordId ?? session.questionPlan.find(question => question.id === answer.questionId)?.wordId) === id)
  })
  const familiar = ids.filter(id => !weak.includes(id) && data.wordProgress[id] && ['recalling', 'producing', 'mastered'].includes(learningStage(data.wordProgress[id], date, data.words.find(word => word.id === id))))
  const gains = session.skillGains ?? sessionSkillGains(data, session)
  const best = [...SKILLS].sort((a, b) => gains[b] - gains[a])[0]
  return { learned: session.newWordIds, familiar, weak, improvement: gains[best] > 0 ? `${skillLabels[best]}更熟练啦！` : '认真练习一次，记忆就更牢一点。' }
}
