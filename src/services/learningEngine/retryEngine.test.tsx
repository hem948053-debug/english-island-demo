import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createInitialData } from '../../data/demoCourse'
import type { AppData } from '../../types/app'
import type { Question } from '../../types/learning'
import { AnswerCard } from '../../components/learning/AnswerCard'
import { FeedbackPanel } from '../../components/learning/FeedbackPanel'
import { multiSessionFixture } from '../../testing/multiSessionFixture'
import { isAppData } from '../../utils/validation'
import { advanceLearn, beginSession, continueQuestion, retryQuestion } from '../sessionService'
import { createStorageService, type StoragePort } from '../storageService'
import { introduceWord } from './masteryEngine'
import { buildWordQuestion, exerciseType, EXERCISE_TYPES, type ExerciseType } from './questionFactory'
import { buildReinforcementQuestion, feedbackSentence, MAX_ADDED_RETRY_QUESTIONS, retryHint, scheduleRetry } from './retryEngine'

const date = '2026-10-08'
function question(data: AppData, word: string, type: ExerciseType, serial: number): Question {
  return buildWordQuestion(data, data.words.find(item => item.english === word)!, type, serial, date)!
}
function fixture(entries: [string, ExerciseType][] = [
  ['cat', 'listen-image'], ['dog', 'image-word'], ['bird', 'listen-word'], ['fish', 'image-word'],
  ['rabbit', 'listen-image'], ['dog', 'missing-letter'], ['bird', 'sentence-fill'],
]) {
  let data = beginSession(createInitialData(), date)
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
  const plan = entries.map(([word, type], index) => question(data, word, type, index))
  data.activeSession!.questionPlan = plan
  data.activeSession!.currentQuestionIndex = 0
  data.activeSession!.currentQuestionId = plan[0].id
  data.activeSession!.stage = plan[0].type.startsWith('listen') ? 'listen' : 'imageWord'
  return data
}
function current(data: AppData) { return data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex] }
function wrong(question: Question): string {
  return question.variant === 'order' ? JSON.stringify((JSON.parse(question.correctAnswer) as string[]).reverse())
    : question.optionIds!.find(value => value !== question.correctAnswer)!
}
function failTwice(input: AppData) {
  let data = submitQuestionAnswer(input, wrong(current(input)), { date }).data
  data = retryQuestion(data)
  return submitQuestionAnswer(data, wrong(current(data)), { date }).data
}
function pass(input: AppData) {
  return continueQuestion(submitQuestionAnswer(input, current(input).correctAnswer, { date }).data)
}
function revealed(data: AppData) {
  data.activeSession!.questionFeedback = 'reveal'
  current(data).attempts = 2
  return data
}
function assertSpacing(data: AppData) {
  const session = data.activeSession!
  for (const item of session.retryQueue ?? []) {
    const source = session.questionPlan.findIndex(question => question.id === item.sourceQuestionId)
    const target = session.questionPlan.findIndex(question => question.id === item.questionId)
    expect(target - source).toBeGreaterThanOrEqual(3)
    expect(target - source).toBeLessThanOrEqual(5)
    expect(session.questionPlan.slice(source + 1, target).every(question => question.wordId !== item.wordId)).toBe(true)
    expect(exerciseType(session.questionPlan[target])).not.toBe(exerciseType(session.questionPlan[source]))
    expect(item.scheduledIndex).toBe(target)
  }
  for (let index = 1; index < session.questionPlan.length; index++) {
    expect(session.questionPlan[index].wordId).not.toBe(session.questionPlan[index - 1].wordId)
    if (index >= 2) expect(session.questionPlan.slice(index - 2, index + 1).map(exerciseType)).not.toEqual(Array(3).fill(exerciseType(session.questionPlan[index])))
  }
}

describe('RetryEngine correction and persistence', () => {
  it('does not reveal/queue the first error, and discounts a second-attempt correction', () => {
    let data = fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['bird', 'image-word'], ['fish', 'listen-image']])
    data = submitQuestionAnswer(data, wrong(current(data)), { date }).data
    expect(data.activeSession!.questionFeedback).toBe('retry')
    expect(data.activeSession!.wrongCount).toBe(0)
    expect(data.activeSession!.retryQueue).toEqual([])
    expect(data.activeSession!.answers).toHaveLength(1)
    expect(scheduleRetry(data, data.activeSession!, current(data)).session).toBe(data.activeSession)
    data = retryQuestion(data)
    expect(data.activeSession!.selectedAnswer).toBeUndefined()
    data = submitQuestionAnswer(data, current(data).correctAnswer, { date }).data
    expect(data.activeSession!.questionFeedback).toBe('correct')
    expect(data.wordProgress['demo-cat'].meaning).toBe(0.18)
    expect(data.activeSession!.retryQueue).toEqual([])
  })

  it('reveals after two failures and inserts another cue after two to four intervening questions', () => {
    const data = failTwice(fixture())
    expect(data.activeSession!.questionFeedback).toBe('reveal')
    expect(data.activeSession!.wrongCount).toBe(1)
    expect(data.activeSession!.retryQueue![0]).toMatchObject({ wordId: 'demo-cat', generation: 1, outcome: 'pending' })
    expect(current(data).attempts).toBe(2)
    assertSpacing(data)
    expect(isAppData(data)).toBe(true)
  })

  it('reuses a later original alternate exercise without rerolling its answers', () => {
    const data = revealed(fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['bird', 'image-word'], ['cat', 'listen-word'], ['fish', 'image-word']]))
    const before = structuredClone(data)
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.reused).toBe(true)
    expect(result.session.questionPlan).toEqual(before.activeSession!.questionPlan)
    expect(result.session.retryAddedQuestionIds).toEqual([])
    expect(data).toEqual(before)
    expect(result.session.retryQueue![0].questionId).toBe(before.activeSession!.questionPlan[3].id)
  })

  it('delays an original target that would be too early using another learned word', () => {
    const data = revealed(fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['cat', 'listen-word'], ['bird', 'image-word'], ['fish', 'listen-image']]))
    const original = structuredClone(data.activeSession!.questionPlan)
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.scheduled).toBe(true)
    expect(result.session.retryAddedQuestionIds).toHaveLength(1)
    const originalIds = new Set(original.map(question => question.id))
    expect(result.session.questionPlan.filter(question => originalIds.has(question.id))).toEqual(original)
    assertSpacing({ ...data, activeSession: result.session })
  })

  it('creates two intervening learned-word exercises when the failure occurs at the end', () => {
    const data = failTwice(fixture([['cat', 'listen-image']]))
    const session = data.activeSession!
    expect(session.questionPlan).toHaveLength(4)
    expect(session.retryAddedQuestionIds).toHaveLength(3)
    expect(session.retryQueue![0].scheduledIndex).toBe(3)
    assertSpacing(data)
  })

  it('changes a no-image listening exercise into Chinese recall instead of repeating audio choices', () => {
    const data = multiSessionFixture()
    const source = question(data, 'pencil', 'listen-word', 0)
    const next = buildReinforcementQuestion(data, source, 1)!
    expect(next.type).toBe('chinese-word')
    expect(exerciseType(next)).not.toBe(exerciseType(source))
    expect(buildReinforcementQuestion(data, next, 2, ['listen-word', 'chinese-word'])?.type).toBe('spell')
  })

  it('compares actual adventure and sentence formats rather than their legacy container type', () => {
    const data = createInitialData()
    const source = { ...question(data, 'cat', 'listen-image', 0), type: 'adventure' as const, variant: 'visual' as const }
    const result = buildReinforcementQuestion(data, source, 1)!
    expect(result.type).toBe('image-word')
    const order = question(data, 'cat', 'sentence-order', 1)
    expect(exerciseType(buildReinforcementQuestion(data, order, 1)!)).toBe('sentence-fill')
  })

  it('uses a third cue on repeated failure, then stops the loop and retains tomorrow review', () => {
    let data = failTwice(fixture())
    const first = data.activeSession!.retryQueue![0]
    data = continueQuestion(data)
    while (data.activeSession!.currentQuestionIndex < first.scheduledIndex) data = pass(data)
    data = failTwice(data)
    expect(data.activeSession!.retryQueue![0].outcome).toBe('wrong')
    expect(data.activeSession!.retryQueue).toHaveLength(2)
    const second = data.activeSession!.retryQueue![1]
    expect(data.activeSession!.questionPlan[second.scheduledIndex].type).toBe('chinese-word')
    assertSpacing(data)
    data = continueQuestion(data)
    while (data.activeSession!.currentQuestionIndex < second.scheduledIndex) data = pass(data)
    data = failTwice(data)
    expect(data.activeSession!.retryQueue).toHaveLength(2)
    expect(data.activeSession!.retryQueue!.every(item => item.completed && item.outcome === 'wrong')).toBe(true)
    expect(data.activeSession!.retryDeferrals).toContainEqual({ wordId: 'demo-cat', sourceQuestionId: current(data).id, reason: 'word-limit' })
    expect(data.wordProgress['demo-cat'].nextReviewAt).toBe('2026-10-09')
  })

  it('supports three different error words without the former global two-word limit', () => {
    let data = fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['bird', 'image-word'], ['fish', 'listen-word'],
      ['rabbit', 'image-word'], ['cat', 'missing-letter'], ['dog', 'sentence-order'], ['bird', 'missing-letter']])
    for (let index = 0; index < 3; index++) { data = failTwice(data); if (index < 2) data = continueQuestion(data) }
    expect(data.activeSession!.retryQueue).toHaveLength(3)
    expect(new Set(data.activeSession!.retryQueue!.map(item => item.wordId)).size).toBe(3)
    assertSpacing(data)
  })

  it('does not push an earlier pending retry past its four-question spacing deadline', () => {
    const data = fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['bird', 'image-word'], ['fish', 'listen-word'],
      ['rabbit', 'image-word'], ['cat', 'missing-letter'], ['bird', 'sentence-order'], ['fish', 'missing-letter']])
    data.activeSession!.questionPlan[0].attempts = 2
    data.activeSession!.retryQueue = [{ wordId: 'demo-cat', sourceQuestionId: data.activeSession!.questionPlan[0].id,
      questionId: data.activeSession!.questionPlan[5].id, scheduledIndex: 5, completed: false }]
    data.activeSession!.currentQuestionIndex = 1; data.activeSession!.currentQuestionId = current(data).id
    revealed(data)
    const before = structuredClone(data)
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.scheduled).toBe(true)
    expect(result.session.retryQueue![0].scheduledIndex).toBe(5)
    expect(result.session.retryQueue![1].scheduledIndex).toBe(6)
    expect(data).toEqual(before)
    assertSpacing({ ...data, activeSession: result.session })
  })

  it('caps added question load and discards unsuccessful tentative bridge insertions', () => {
    const data = revealed(fixture([['cat', 'listen-image']]))
    data.activeSession!.retryAddedQuestionIds = Array.from({ length: MAX_ADDED_RETRY_QUESTIONS - 1 }, (_, index) => `old-added:${index}`)
    const original = structuredClone(data.activeSession!.questionPlan)
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.reason).toBe('session-limit')
    expect(result.session.questionPlan).toEqual(original)
    expect(result.session.retryAddedQuestionIds).toHaveLength(MAX_ADDED_RETRY_QUESTIONS - 1)
  })

  it('still reuses an existing alternate at the added-question cap', () => {
    const data = revealed(fixture([['cat', 'image-word'], ['dog', 'listen-word'], ['bird', 'image-word'], ['cat', 'listen-word']]))
    data.activeSession!.retryAddedQuestionIds = Array.from({ length: MAX_ADDED_RETRY_QUESTIONS }, (_, index) => `old-added:${index}`)
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.scheduled).toBe(true); expect(result.reused).toBe(true)
  })

  it('defers an impossible one-word spacing without introducing unlearned bridge words', () => {
    let data = fixture([['cat', 'listen-image']])
    data.activeSession!.newWordIds = []; data.activeSession!.reviewWordIds = ['demo-cat']
    data.wordProgress = { 'demo-cat': introduceWord(undefined, 'demo-cat', date) }
    data = failTwice(data)
    expect(data.activeSession!.questionPlan).toHaveLength(1)
    expect(data.activeSession!.retryDeferrals![0].reason).toBe('spacing-unavailable')
    expect(Object.keys(data.wordProgress)).toEqual(['demo-cat'])
    expect(data.wordProgress['demo-cat'].nextReviewAt).toBe('2026-10-09')
  })

  it('returns no question if every supported alternate is excluded', () => {
    const data = createInitialData()
    expect(buildReinforcementQuestion(data, question(data, 'cat', 'image-word', 0), 2, EXERCISE_TYPES)).toBeUndefined()
  })

  it('is idempotent and survives saved retry/outcome/auto-play state without duplicate scheduling', () => {
    let data = failTwice(fixture())
    data.activeSession!.autoPlayedQuestionIds = [current(data).id]
    const result = scheduleRetry(data, data.activeSession!, current(data))
    expect(result.session).toBe(data.activeSession)
    let raw: string | null = null
    const port: StoragePort = { getItem: () => raw, setItem: (_key, value) => { raw = value }, removeItem: () => { raw = null } }
    createStorageService(port).save(data)
    const restored = createStorageService(port).load()
    expect(restored.status).toBe('ready')
    if (restored.status !== 'ready') return
    data = restored.data
    const retry = data.activeSession!.retryQueue![0]
    expect(data.activeSession!.autoPlayedQuestionIds).toHaveLength(1)
    expect(scheduleRetry(data, data.activeSession!, current(data)).session).toBe(data.activeSession)
    data = continueQuestion(data)
    while (data.activeSession!.currentQuestionIndex < retry.scheduledIndex) data = pass(data)
    data = submitQuestionAnswer(data, current(data).correctAnswer, { date }).data
    expect(data.activeSession!.retryQueue![0]).toMatchObject({ completed: true, outcome: 'correct' })
    expect(isAppData(data)).toBe(true)
    delete data.activeSession!.retryAddedQuestionIds; delete data.activeSession!.retryDeferrals
    data.activeSession!.retryQueue!.forEach(item => { delete item.generation; delete item.outcome })
    expect(isAppData(data)).toBe(true)
  })
})

describe('teaching feedback', () => {
  const noOp = () => {}
  it('keeps the first hint free of the revealed answer and offers normal/slow listening repetition', () => {
    const props = { english: 'cat', chinese: '猫', sentence: 'This is a cat.', onContinue: noOp, onWordAudio: noOp,
      onSentenceAudio: noOp, onRetryAudio: noOp, onSlowRetryAudio: noOp }
    const first = renderToStaticMarkup(<FeedbackPanel {...props} feedback="retry" questionType="listen-word" />)
    expect(first).not.toContain('This is a cat.')
    expect(first).not.toContain('<strong>cat</strong>')
    expect(first).toContain('再听一次'); expect(first).toContain('慢速')
    const image = renderToStaticMarkup(<FeedbackPanel {...props} feedback="retry" questionType="image-word" />)
    expect(image).not.toContain('再听一次')
    const second = renderToStaticMarkup(<FeedbackPanel {...props} feedback="reveal" questionType="listen-word" />)
    expect(second).toContain('<strong>cat</strong>'); expect(second).toContain('This is a cat.')
  })

  it('uses different prompts for sentence listening/order/fill and an orange retry state on ordering', () => {
    expect(retryHint({ type: 'sentence', variant: 'listen' })).toContain('听')
    expect(retryHint({ type: 'sentence', variant: 'order' })).toContain('词块')
    expect(retryHint({ type: 'sentence', variant: 'blank' })).toContain('缺少')
    const data = createInitialData()
    const item = question(data, 'cat', 'sentence-order', 0)
    const html = renderToStaticMarkup(<AnswerCard question={item} words={data.words} selected={wrong(item)} feedback="retry"
      onSelect={noOp} onAudio={noOp} onSlowAudio={noOp} />)
    expect(html).toContain('lesson-order-answer wrong')
  })

  it('reveals the actual exercise sentence instead of an unrelated generic example', () => {
    const data = createInitialData()
    const order = question(data, 'cat', 'sentence-order', 0)
    order.audioText = 'I like cats.'
    expect(feedbackSentence(order, 'This is a cat.')).toBe('I like cats.')
    const fill = question(data, 'cat', 'sentence-fill', 1)
    fill.prompt = '填一填：I have a ____.'; fill.correctAnswer = 'cat'
    expect(feedbackSentence(fill, 'This is a cat.')).toBe('I have a cat.')
  })
})
