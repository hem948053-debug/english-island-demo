import type { AppData } from '../../types/app'
import type { Question } from '../../types/learning'
import type { Word } from '../../types/content'
import type { Skill } from '../../types/progress'
import { addLocalDays, localDate } from '../dateService'
import { createWordSkillProgress } from './masteryEngine'
import { primarySkill } from './skillEvidence'
import { buildWordQuestion, EXERCISE_TYPES, exerciseType, type ExerciseType } from './questionFactory'
import { spellingExercise } from './difficultyEngine'
import { mistakesForProgress } from './mistakePool'
import { policyAllowsQuestion, resolveLearningPolicy } from './learningPolicy'
import { buildTextbookQuestions } from './textbookQuestions'

export interface QuestionDecision { questionId: string; wordId: string; exercise: string; skill: Skill; reason: string; priority: number }
export interface QuestionPlanResult { questions: Question[]; decisions: QuestionDecision[]; warnings: string[] }
interface Candidate { question: Question; word: Word; priority: number; reason: string }

function candidate(data: AppData, word: Word, type: ExerciseType, serial: number, date: string, fixed?: Question): Candidate | undefined {
  const progress = data.wordProgress[word.id] ?? createWordSkillProgress(word.id)
  if (['missing-letter', 'missing-letters', 'letter-order', 'full-spelling'].includes(type) && type !== spellingExercise(data, word)) return undefined
  if (!fixed && type === 'chinese-word' && progress.meaning < 2.5 && buildWordQuestion(data, word, 'image-word', serial, date)) return undefined
  const question = fixed ?? buildWordQuestion(data, word, type, serial, date)
  if (!question || !policyAllowsQuestion(word, question)) return undefined
  const skill = primarySkill(question)
  const mistake = mistakesForProgress(progress)[skill]
  const recentError = !!mistake && !mistake.resolved || progress.recentErrors.some(error => error.skill === skill && error.date >= addLocalDays(date, -7) && error.date <= date)
  const unit = data.units.find(item => item.id === word.unitId)
  const objectives = unit?.learningObjectives.join(' ').toLowerCase() ?? ''
  const goal = { meaning: /理解|认出|词汇|meaning|recogn/, listening: /听|listen/, spelling: /拼|spell/, sentence: /句|sentence/ }[skill].test(objectives)
  const history = [...data.sessionHistory.slice(-3), ...(data.activeSession ? [data.activeSession] : [])]
    .flatMap(session => session.answers.map(answer => ({ answer, question: session.questionPlan.find(item => item.id === answer.questionId) })))
    .filter(item => item.answer.wordId === word.id || item.question?.wordId === word.id)
    .slice(-8)
  const repeated = history.filter(item => item.question && exerciseType(item.question) === exerciseType(question)).length
  const preferWordAudio = progress.meaning >= 2.5 || ['recalling', 'producing', 'mastered'].includes(progress.stage)
  let priority = (5 - progress[skill]) * 2 + (recentError ? 5 : 0) + (goal ? 0.75 : 0) - repeated * 0.6
  if (type === 'listen-word' && preferWordAudio || type === 'listen-image' && !preferWordAudio) priority += 0.5
  if (type === 'image-word' && progress.meaning < 2.5 || type === 'chinese-word' && progress.meaning >= 2.5) priority += 0.4
  if (type === 'sentence-order' && ['recalling', 'producing', 'mastered'].includes(progress.stage)) priority += 0.5
  // New learners first establish meaning/sound; a small scaffolded spelling/sentence exercise is still available.
  if (['introduced', 'recognizing'].includes(progress.stage) && ['spelling', 'sentence'].includes(skill)) priority -= 1.25
  return { question, word, priority, reason: recentError ? `最近${skill}错误` : goal ? `${skill}薄弱，符合单元目标` : `${skill}能力巩固` }
}

/** Rearrange the entire plan, including adventure exercises. Never return an unchecked fallback. */
function arrange(candidates: Candidate[]): Candidate[] {
  if (!candidates.length) return []
  const multipleWords = new Set(candidates.map(item => item.word.id)).size > 1
  const remaining = [...candidates]
  const result: Candidate[] = []
  const failed = new Set<string>()
  let explored = 0
  function search(): boolean {
    if (!remaining.length) return true
    if (++explored > 50000) return false
    const last = result.at(-1)
    const previous = result.at(-2)
    const words = new Map<string, number>()
    const types = new Map<string, number>()
    for (const item of remaining) {
      words.set(item.word.id, (words.get(item.word.id) ?? 0) + 1)
      const type = exerciseType(item.question)
      types.set(type, (types.get(type) ?? 0) + 1)
    }
    if (multipleWords && [...words].some(([wordId, count]) => count > Math.ceil((remaining.length - Number(last?.word.id === wordId)) / 2))) return false
    if ([...types].some(([type, count]) => {
      const trailing = last && exerciseType(last.question) === type ? 1 + Number(!!previous && exerciseType(previous.question) === type) : 0
      return count > 2 * (remaining.length - count + 1) - trailing
    })) return false
    const state = `${remaining.map(item => item.question.id).sort().join(',')}|${last?.word.id}:${last && exerciseType(last.question)}:${previous && exerciseType(previous.question)}`
    if (failed.has(state)) return false
    const choices = [...remaining].sort((a, b) => Number(a.question.type === 'adventure') - Number(b.question.type === 'adventure') || b.priority - a.priority)
    for (const item of choices) {
      if (multipleWords && last?.word.id === item.word.id) continue
      const type = exerciseType(item.question)
      if (last && previous && exerciseType(last.question) === type && exerciseType(previous.question) === type) continue
      const index = remaining.indexOf(item)
      remaining.splice(index, 1); result.push(item)
      if (search()) return true
      result.pop(); remaining.splice(index, 0, item)
    }
    failed.add(state)
    return false
  }
  return search() ? result : []
}

export function createQuestionPlan(data: AppData, unitId: string, newWordIds: string[], reviewWordIds: string[], date = localDate()): QuestionPlanResult {
  const unit = data.units.find(item => item.id === unitId)
  if (!unit) return { questions: [], decisions: [], warnings: ['当前单元不存在'] }
  const courseUnits = new Set(data.units.filter(item => item.courseId === unit.courseId && item.status === 'ready').map(item => item.id))
  const newIds = new Set(newWordIds)
  const target = [...new Set([...newWordIds, ...reviewWordIds])].flatMap(id => {
    const word = data.words.find(item => item.id === id)
    return word && courseUnits.has(word.unitId) && (!newIds.has(id) || word.unitId === unitId) ? [word] : []
  })
  const warnings: string[] = []
  for (const word of target) {
    const policy = resolveLearningPolicy(data, word)
    if (policy.gaps.length) warnings.push(`${word.english} 教学必需能力待补充：${policy.gaps.join('、')}；不会自动豁免或补分`)
  }
  if (target.length !== new Set([...newWordIds, ...reviewWordIds]).size) warnings.push('已跳过失效、其他课程或跨单元的新词引用')
  if (target.length === 1) warnings.push('只有一个目标词，无法避免相邻题目出现同词；使用不同练习线索')
  const selected: Candidate[] = []
  let serial = 0
  const used = new Set<string>()
  function add(item: Candidate, reason?: string) {
    if (reason) item.reason = reason
    if (reason === '新词最低meaning覆盖') item.priority += 1
    selected.push(item); used.add(`${item.word.id}:${exerciseType(item.question)}`)
  }
  function best(word: Word, types = EXERCISE_TYPES, diversify = false) {
    const skillFor = (type: ExerciseType) => type.startsWith('listen') ? 'listening' : ['image-word', 'chinese-word'].includes(type) ? 'meaning' : type.startsWith('sentence') ? 'sentence' : 'spelling'
    const allowedSkills = new Set(types.map(skillFor))
    const fixed = (['vocabulary', 'communication', 'letters'] as const).flatMap(section => buildTextbookQuestions(data, word.unitId, section))
      .filter(question => question.wordId === word.id && allowedSkills.has(primarySkill(question)))
      .map(question => candidate(data, word, 'chinese-word', serial, date, question))
    return [...types.map(type => candidate(data, word, type, serial, date)), ...fixed].filter((item): item is Candidate => !!item && !used.has(`${word.id}:${exerciseType(item.question)}`))
      .map(item => { if (diversify) item.priority -= selected.filter(prior => exerciseType(prior.question) === exerciseType(item.question)).length * 1.2; return item })
      .sort((a, b) => b.priority - a.priority)[0]
  }
  for (const word of target.filter(item => newIds.has(item.id))) {
    for (const [skill, types] of [['meaning', ['image-word', 'chinese-word']], ['listening', ['listen-image', 'listen-word']]] as const) {
      const item = best(word, [...types])
      if (item) { add(item, `新词最低${skill}覆盖`); serial++ }
      else warnings.push(`${word.english} 缺少${skill}题所需素材或有效干扰项，已跳过该题型`)
    }
  }
  const reviews = target.filter(item => !newIds.has(item.id))
  for (const word of reviews) {
    const item = best(word, EXERCISE_TYPES, true)
    if (item) { add(item); serial++ }
    else warnings.push(`${word.english} 暂无可用练习内容`)
  }
  // Keep the existing adventure feedback layer for lessons. Its actual exercises follow the same constraints.
  const adventureCount = newIds.size ? Math.min(4, target.length === 1 ? 1 : 4) : 0
  const adventureTargets = reviews.length >= 4 ? reviews.slice(-4) : target
  let converted = 0
  for (const word of adventureTargets) {
    if (converted >= adventureCount) break
    const item = selected.find(item => item.word.id === word.id && !newIds.has(word.id)
      && ['listen-image', 'missing-letter', 'chinese-word'].includes(exerciseType(item.question)))
    if (item) {
      const type = exerciseType(item.question)
      item.question.type = 'adventure'; item.question.variant = type === 'listen-image' ? 'visual' : type === 'missing-letter' ? 'blank' : 'text'
      converted++
    }
  }
  const limit = newIds.size ? 18 : 10
  const desired = Math.min(limit, newIds.size ? Math.max(12, target.length * 2 + 4) : Math.max(6, target.length))
  while (selected.length < desired) {
    const candidates = target.flatMap(word => {
      const chosen = best(word, EXERCISE_TYPES, true)
      const choices = [...EXERCISE_TYPES.flatMap(type => {
      if (used.has(`${word.id}:${type}`)) return []
      const item = candidate(data, word, type, serial, date)
      if (!item) return []
      const count = selected.filter(prior => prior.word.id === word.id).length
      const skillCount = selected.filter(prior => primarySkill(prior.question) === primarySkill(item.question)).length
      item.priority -= count * 2 + skillCount * 0.5
      return [item]
      }), ...(chosen && chosen.question.textbook ? [chosen] : [])]
      return choices
    }).sort((a, b) => b.priority - a.priority)
    if (!candidates.length) break
    const item = candidates[0]
    const type = exerciseType(item.question)
    if (converted < adventureCount && ['listen-image', 'missing-letter', 'chinese-word'].includes(type)) {
      item.question.type = 'adventure'; item.question.variant = type === 'listen-image' ? 'visual' : type === 'missing-letter' ? 'blank' : 'text'
      converted++
    }
    add(item); serial++
  }
  if (selected.length > limit) warnings.push('目标词过多：优先保留最低覆盖，未截断必需题目')
  let arranged = arrange(selected)
  // If the material cannot satisfy ordering, drop optional enrichment before touching coverage.
  while (!arranged.length && selected.length) {
    const index = selected.map(item => !item.reason.startsWith('新词最低') && selected.filter(other => other.word.id === item.word.id).length > 1).lastIndexOf(true)
    if (index < 0) break
    selected.splice(index, 1); arranged = arrange(selected)
  }
  if (!arranged.length && selected.length) warnings.push('素材无法满足题目排列约束，未生成连续重复题目')
  return { questions: arranged.map(item => item.question), decisions: arranged.map(item => ({ questionId: item.question.id,
    wordId: item.word.id, exercise: exerciseType(item.question), skill: primarySkill(item.question), reason: item.reason,
    priority: Math.round(item.priority * 100) / 100 })), warnings }
}
