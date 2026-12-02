import type { AppData } from '../../types/app'
import type { LearningSession, Question, RetryDeferral } from '../../types/learning'
import { buildWordQuestion, courseWordPool, EXERCISE_TYPES, exerciseType, type ExerciseType } from './questionFactory'
import { policyAllowsQuestion } from './learningPolicy'

export const MAX_RETRIES_PER_WORD = 2
export const MAX_ADDED_RETRY_QUESTIONS = 6

function alternatives(source: Question): ExerciseType[] {
  switch (exerciseType(source)) {
    case 'listen-image': case 'listen-word': return ['image-word', 'chinese-word', 'missing-letter', 'sentence-fill', 'sentence-order']
    case 'image-word': return ['listen-word', 'chinese-word', 'listen-image', 'missing-letter']
    case 'chinese-word': return ['listen-word', 'image-word', 'missing-letter', 'listen-image']
    case 'missing-letter': case 'missing-letters': case 'letter-order': case 'full-spelling': return ['chinese-word', 'image-word', 'listen-word', 'sentence-fill']
    case 'sentence-order': return ['sentence-fill', 'sentence-listening', 'chinese-word', 'listen-word']
    case 'sentence-fill': return ['sentence-order', 'sentence-listening', 'chinese-word', 'listen-word']
    case 'sentence-listening': return ['sentence-fill', 'sentence-order', 'image-word', 'chinese-word']
    default: return ['image-word', 'chinese-word', 'listen-word', 'missing-letter']
  }
}

export function buildReinforcementQuestion(data: AppData, source: Question, generation: number, excluded: string[] = []): Question | undefined {
  const word = data.words.find(item => item.id === source.wordId)
  if (!word) return undefined
  const types = generation > 1 && !exerciseType(source).startsWith('sentence')
    ? [...new Set<ExerciseType>(['chinese-word', ...alternatives(source)])] : alternatives(source)
  for (const type of types) {
    if (type === exerciseType(source) || excluded.includes(type)) continue
    const question = buildWordQuestion(data, word, type, generation, source.id)
    if (!question || !policyAllowsQuestion(word, question)) continue
    question.id = `retry:${source.id}:${generation}:${word.id}`
    return question
  }
  return undefined
}

/** Check only changed boundaries: an older saved plan may have unrelated legacy repetitions. */
function fits(plan: Question[], at: number, question: Question): boolean {
  const next = [...plan.slice(0, at), question, ...plan.slice(at)]
  for (let index = Math.max(1, at - 1); index <= Math.min(next.length - 1, at + 2); index++) {
    if (next[index].wordId && next[index].wordId === next[index - 1].wordId) return false
    if (index >= 2 && [next[index - 2], next[index - 1]].every(item => exerciseType(item) === exerciseType(next[index]))) return false
  }
  return true
}

function bridgeQuestion(data: AppData, session: LearningSession, source: Question, plan: Question[], at: number, serial: number, following?: Question): Question | undefined {
  const word = data.words.find(item => item.id === source.wordId)
  if (!word) return undefined
  const inSession = new Set([...session.newWordIds, ...session.reviewWordIds])
  const waitingWords = new Set((session.retryQueue ?? []).filter(item => !item.completed).map(item => item.wordId))
  const pool = courseWordPool(data, word).filter(item => item.id !== source.wordId
    && !waitingWords.has(item.id)
    && (inSession.has(item.id) || data.wordProgress[item.id]?.firstSeenAt || data.wordProgress[item.id]?.firstLearnedAt))
  for (const target of pool) {
    for (const type of EXERCISE_TYPES) {
      const question = buildWordQuestion(data, target, type, serial, source.id)
      if (!question || !policyAllowsQuestion(target, question)) continue
      question.id = `retry-bridge:${source.id}:${serial}:${target.id}:${type}`
      if (!fits(plan, at, question)) continue
      const withBridge = [...plan.slice(0, at), question, ...plan.slice(at)]
      if (!following || fits(withBridge, at + 1, following)) return question
    }
  }
  return undefined
}

function alignQueue(session: LearningSession): void {
  for (const item of session.retryQueue ?? []) {
    const index = session.questionPlan.findIndex(question => question.id === item.questionId)
    if (index >= 0) item.scheduledIndex = index
  }
}

export function completeRetry(session: LearningSession, questionId: string, correct: boolean): void {
  const item = session.retryQueue?.find(item => item.questionId === questionId)
  if (item) { item.completed = true; item.outcome = correct ? 'correct' : 'wrong' }
}

export interface RetryScheduleResult { session: LearningSession; scheduled: boolean; reused?: boolean; reason?: RetryDeferral['reason'] }

/** Called after the second failed attempt. Inserts only; never rerolls an original question. */
export function scheduleRetry(data: AppData, session: LearningSession, source: Question): RetryScheduleResult {
  if (!source.wordId || (source.attempts ?? 0) < 2 || session.questionFeedback !== 'reveal'
    || session.questionPlan[session.currentQuestionIndex]?.id !== source.id) return { session, scheduled: false }
  const queue = session.retryQueue ?? []
  if (queue.some(item => item.sourceQuestionId === source.id) || session.retryDeferrals?.some(item => item.sourceQuestionId === source.id)
    || queue.some(item => item.wordId === source.wordId && !item.completed)) return { session, scheduled: false }
  const next = structuredClone(session)
  const wordRetries = queue.filter(item => item.wordId === source.wordId)
  const generation = wordRetries.length + 1
  function deferred(reason: RetryDeferral['reason']): RetryScheduleResult {
    // Failed skill evidence already schedules this word for tomorrow and later-today review.
    const result = structuredClone(session)
    result.retryDeferrals = [...(result.retryDeferrals ?? []), { wordId: source.wordId!, sourceQuestionId: source.id, reason }]
    return { session: result, scheduled: false, reason }
  }
  if (generation > MAX_RETRIES_PER_WORD) return deferred('word-limit')
  const usedTypes = wordRetries.flatMap(item => [item.questionId, item.sourceQuestionId])
    .flatMap(id => session.questionPlan.find(question => question.id === id) ?? []).map(exerciseType)
  let question = buildReinforcementQuestion(data, source, generation, usedTypes)
  if (!question) return deferred('no-alternate-type')
  const added = [...(session.retryAddedQuestionIds ?? queue.filter(item => item.questionId.startsWith('retry:')).map(item => item.questionId))]
  const start = session.currentQuestionIndex
  const minimum = start + 3 // two complete intervening questions
  const maximum = start + 5 // four complete intervening questions

  function preservesDeadlines(plan: Question[]): boolean {
    return (session.retryQueue ?? []).filter(item => !item.completed).every(item => {
      const sourceIndex = plan.findIndex(question => question.id === item.sourceQuestionId)
      const retryIndex = plan.findIndex(question => question.id === item.questionId)
      const oldSourceIndex = session.questionPlan.findIndex(question => question.id === item.sourceQuestionId)
      const oldRetryIndex = session.questionPlan.findIndex(question => question.id === item.questionId)
      return sourceIndex < 0 || retryIndex < 0 || retryIndex - sourceIndex <= Math.max(5, oldRetryIndex - oldSourceIndex)
    })
  }

  function insertBridge(at: number): boolean {
    if (added.length >= MAX_ADDED_RETRY_QUESTIONS) return false
    const lastBridge = at === next.questionPlan.length && at + 1 === minimum
    const bridge = bridgeQuestion(data, next, source, next.questionPlan, at, added.length + 1000, lastBridge ? question : undefined)
    if (!bridge) return false
    const candidatePlan = [...next.questionPlan.slice(0, at), bridge, ...next.questionPlan.slice(at)]
    if (!preservesDeadlines(candidatePlan)) return false
    next.questionPlan.splice(at, 0, bridge); added.push(bridge.id)
    return true
  }
  // If an original target would appear too early, insert another learned word ahead of it.
  for (let at = start + 1; at < minimum; at++) {
    if (next.questionPlan[at]?.wordId === source.wordId && !insertBridge(at)) {
      return deferred(added.length >= MAX_ADDED_RETRY_QUESTIONS ? 'session-limit' : 'spacing-unavailable')
    }
  }
  while (next.questionPlan.length < minimum) {
    if (!insertBridge(next.questionPlan.length)) return deferred(added.length >= MAX_ADDED_RETRY_QUESTIONS ? 'session-limit' : 'spacing-unavailable')
  }
  // Reuse an unattempted original exercise if it already reinforces the word with another cue.
  const preferred = alternatives(source).filter(type => !usedTypes.includes(type) && type !== exerciseType(source))
  const existingIndex = next.questionPlan.findIndex((item, index) => index >= minimum && index <= maximum
    && item.wordId === source.wordId && !item.attempts && preferred.includes(exerciseType(item) as ExerciseType)
    && !queue.some(retry => retry.questionId === item.id))
  let index = existingIndex
  const reused = index >= 0
  if (index < 0) {
    if (added.length >= MAX_ADDED_RETRY_QUESTIONS) return deferred('session-limit')
    const attempted = [...usedTypes]
    while (question) {
      for (let at = minimum; at <= Math.min(maximum, next.questionPlan.length); at++) {
        if (fits(next.questionPlan, at, question)
          && preservesDeadlines([...next.questionPlan.slice(0, at), question, ...next.questionPlan.slice(at)])) { index = at; break }
      }
      if (index >= 0) break
      attempted.push(exerciseType(question))
      question = buildReinforcementQuestion(data, source, generation, attempted)
    }
    if (index < 0 || !question) return deferred('spacing-unavailable')
    next.questionPlan.splice(index, 0, question); added.push(question.id)
  }
  next.retryAddedQuestionIds = added
  next.retryQueue = [...(next.retryQueue ?? []), { wordId: source.wordId, sourceQuestionId: source.id,
    questionId: next.questionPlan[index].id, scheduledIndex: index, completed: false, generation, outcome: 'pending' }]
  alignQueue(next)
  return { session: next, scheduled: true, reused }
}

export function retryHint(question: Pick<Question, 'type' | 'variant'>): string {
  switch (exerciseType(question)) {
    case 'image-word': return '再看看图片，想想它的英文是什么～'
    case 'chinese-word': return '想想这个词的英文，再选一次～'
    case 'listen-image': return '再听一次，注意它的发音～'
    case 'listen-word': return '再听听，哪个单词和声音一样？'
    case 'missing-letter': case 'missing-letters': case 'letter-order': case 'full-spelling': return '慢慢读这个词，想想字母的顺序～'
    case 'sentence-fill': return '读一读句子，想想缺少哪个单词～'
    case 'sentence-order': return '先想想谁在做什么，再排一次词块～'
    case 'sentence-listening': return '再听一次整句话，留意里面的单词～'
    default: return '再想一想，试试看～'
  }
}

export function feedbackSentence(question: Question, fallback: string): string {
  const type = exerciseType(question)
  if (type === 'sentence-order' || type === 'sentence-listening') return question.audioText ?? fallback
  if (type === 'sentence-fill') return question.prompt.replace(/^填一填[:：]\s*/, '').replace('____', question.correctAnswer)
  return fallback
}
