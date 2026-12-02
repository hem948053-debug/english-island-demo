import type { AppData } from '../../types/app'
import type { Question } from '../../types/learning'
import { createQuestionPlan } from './questionEngine'
import { buildWordQuestion, exerciseType, type ExerciseType } from './questionFactory'
import { spellingExercise } from './difficultyEngine'
import { policyAllowsQuestion } from './learningPolicy'

export const LESSON_PHASES = ['understanding', 'listening', 'spelling', 'application', 'review'] as const
function phase(question: Question): NonNullable<Question['phase']> {
  if (question.textbook && question.phase) return question.phase
  const type = exerciseType(question)
  return question.type === 'adventure' ? 'review' : type.startsWith('sentence') ? 'application'
    : ['missing-letter', 'missing-letters', 'letter-order', 'full-spelling'].includes(type) ? 'spelling'
      : type.startsWith('listen') ? 'listening' : 'understanding'
}

/** Adaptive selection stays reusable for review sessions; new lessons teach in a stable sequence. */
export function createLessonQuestionPlan(data: AppData, unitId: string, newIds: string[], reviewIds: string[], date: string, maximum = 18): Question[] {
  const base = createQuestionPlan(data, unitId, newIds, reviewIds, date)
  const plan = base.questions.map(item => ({ ...item, phase: phase(item) }))
  const accepted = new Set(base.questions.map(item => item.wordId))
  const targets = [...new Set([...newIds, ...reviewIds])].filter(id => accepted.has(id)).flatMap(id => data.words.find(word => word.id === id) ?? [])
  for (const p of ['spelling', 'application'] as const) {
    const count = Math.min(maximum <= 10 ? 1 : 2, targets.length)
    for (const word of [...targets].sort((a, b) => (data.wordProgress[a.id]?.[p === 'spelling' ? 'spelling' : 'sentence'] ?? 0)
      - (data.wordProgress[b.id]?.[p === 'spelling' ? 'spelling' : 'sentence'] ?? 0))) {
      if (plan.filter(item => item.phase === p).length >= count) break
      if (plan.some(item => item.phase === p && item.wordId === word.id)) continue
      const types: ExerciseType[] = p === 'spelling' ? [spellingExercise(data, word)] : ['sentence-fill', 'sentence-order', 'sentence-listening']
      const question = types.flatMap(type => buildWordQuestion(data, word, type, 100 + plan.length, date) ?? [])[0]
      if (question && policyAllowsQuestion(word, question)) plan.push({ ...question, phase: p })
    }
  }
  // A lesson's old words are tested at the end rather than displacing initial new-word teaching.
  for (const item of plan) if (reviewIds.includes(item.wordId ?? '') && ['understanding', 'listening'].includes(item.phase)) item.phase = 'review'
  if (maximum > 18) {
    for (const word of targets) {
      if (plan.length >= maximum) break
      const type: ExerciseType = plan.some(item => item.wordId === word.id && exerciseType(item) === 'sentence-order') ? 'sentence-listening' : 'sentence-order'
      const question = buildWordQuestion(data, word, type, 300 + plan.length, date)
      if (question && policyAllowsQuestion(word, question)) plan.push({ ...question, phase: 'application' })
    }
  }
  while (plan.length > maximum) {
    const index = plan.map(item => plan.filter(other => other.wordId === item.wordId && other.phase === item.phase).length > 1
      || ['spelling', 'application', 'review'].includes(item.phase) && plan.filter(other => other.phase === item.phase).length > (maximum <= 10 ? 1 : 2)
        && plan.filter(other => other.wordId === item.wordId).length > 1
      || ['spelling', 'application'].includes(item.phase) && plan.filter(other => other.wordId === item.wordId).length > 1).lastIndexOf(true)
    if (index < 0) break
    plan.splice(index, 1)
  }
  const result: Question[] = []
  for (const p of LESSON_PHASES) {
    const block = plan.filter(item => item.phase === p)
    while (block.length) {
      const index = block.findIndex(item => item.wordId !== result.at(-1)?.wordId)
      let item = block.splice(index >= 0 ? index : 0, 1)[0]
      const repeated = result.length >= 2 && result.slice(-2).every(prior => exerciseType(prior) === exerciseType(item))
      if (repeated && item.wordId) {
        const word = data.words.find(word => word.id === item.wordId)!
        const alternative: ExerciseType | undefined = p === 'understanding' ? exerciseType(item) === 'image-word' ? 'chinese-word' : 'image-word'
          : p === 'listening' ? exerciseType(item) === 'listen-image' ? 'listen-word' : 'listen-image' : undefined
        const replacement = alternative && buildWordQuestion(data, word, alternative, 200 + result.length, date)
        if (replacement) item = { ...replacement, phase: p }
      }
      result.push(item)
    }
  }
  return result
}
