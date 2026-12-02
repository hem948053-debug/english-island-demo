import { submitHeardAnswer as submitQuestionAnswer, answerHeardCurrent as answerCurrent } from '../testing/heardAudioFixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { isAppData } from '../utils/validation'
import { addLocalDays } from './dateService'
import { addWords, createCourse, createUnit, editUnit } from './contentService'
import { updateWordProgress, reviewInterval } from './reviewService'
import { answerState } from '../components/learning/AnswerCard'
import { getRetryMessage } from '../components/learning/FeedbackPanel'
import { canSubmitQuestionAnswer } from './questionService'
import { createWordSkillProgress } from './learningEngine/masteryEngine'
import { buildWordQuestion, exerciseType } from './learningEngine/questionFactory'
import { advanceLearn, beginToday, claimReward, continueQuestion, hatchPet, markQuestionAutoPlayed, markWordAutoPlayed, prepareToday, retryQuestion } from './sessionService'

describe('daily learning session', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-05T12:00:00')) })
  afterEach(() => { vi.useRealTimers() })
  it('uses distinct answer states and task-specific retry hints', () => {
    expect(answerState('cat', 'cat', 'cat')).toBe('selected')
    expect(answerState('cat', 'cat', 'cat', 'correct')).toBe('correct')
    expect(answerState('dog', 'dog', 'cat', 'retry')).toBe('wrong')
    expect(answerState('cat', 'dog', 'cat', 'retry')).toBe('default')
    expect(answerState('cat', 'dog', 'cat', 'reveal')).toBe('correct')
    expect(answerState('dog', 'dog', 'cat', 'reveal')).toBe('wrong')
    expect(getRetryMessage('image-word')).toContain('图片')
    expect(getRetryMessage('listen-image')).toContain('听')
  })

  it('requires every word block before checking sentence order', () => {
    const data = beginToday(createInitialData(), '2026-10-05')
    const order = buildWordQuestion(data, data.words[0], 'sentence-order', 0)!
    expect(canSubmitQuestionAnswer(order, JSON.stringify(order.optionIds!.slice(0, 2)))).toBe(false)
    expect(canSubmitQuestionAnswer(order, JSON.stringify(order.optionIds))).toBe(true)
    expect(canSubmitQuestionAnswer(order, JSON.stringify(['wrong', ...order.optionIds!.slice(1)]))).toBe(false)
    const listening = buildWordQuestion(data, data.words[0], 'sentence-listening', 0)!
    expect(listening.audioText).toBeTruthy()
    expect(listening.slowAudioEnabled).toBe(true)
  })

  it('repeats a twice-missed word after two other questions in another format', () => {
    let data = beginToday(createInitialData(), '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    const first = data.activeSession!.questionPlan[0]
    const wrong = first.optionIds!.find(item => item !== first.correctAnswer)!
    data = submitQuestionAnswer(data, wrong).data
    expect(data.activeSession?.retryQueue).toEqual([])
    expect(data.activeSession?.selectedAnswer).toBe(wrong)
    data = retryQuestion(data)
    expect(data.activeSession?.selectedAnswer).toBeUndefined()
    data = submitQuestionAnswer(data, wrong).data
    const queued = data.activeSession!.retryQueue![0]
    expect(queued.wordId).toBe(first.wordId)
    expect(queued.scheduledIndex).toBeGreaterThanOrEqual(3)
    expect(queued.scheduledIndex).toBeLessThanOrEqual(5)
    expect(data.activeSession!.questionPlan[queued.scheduledIndex].type).not.toBe(first.type)
    expect(new Set(data.activeSession!.questionPlan.map(item => item.id)).size).toBe(data.activeSession!.questionPlan.length)
    expect(data.activeSession!.questionPlan.length).toBeLessThanOrEqual(19)
    data = JSON.parse(JSON.stringify(data)) as typeof data
    expect(isAppData(data)).toBe(true)
    for (let index = 0; index < queued.scheduledIndex; index++) {
      data = continueQuestion(data)
      if (index < queued.scheduledIndex - 1) data = submitQuestionAnswer(data, data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex].correctAnswer).data
    }
    expect(data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex].id).toBe(queued.questionId)
    data = submitQuestionAnswer(data, data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex].correctAnswer).data
    expect(data.activeSession!.retryQueue![0].completed).toBe(true)
  })

  it('keeps two intervening questions even when the mistake happens at the end', () => {
    let data = beginToday(createInitialData(), '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    while (data.activeSession!.currentQuestionIndex < data.activeSession!.questionPlan.length - 1) {
      const current = data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex]
      data = answerCurrent(data, current.correctAnswer).data
    }
    const index = data.activeSession!.currentQuestionIndex
    const question = data.activeSession!.questionPlan[index]
    const wrong = question.optionIds!.find(item => item !== question.correctAnswer)!
    data = submitQuestionAnswer(data, wrong).data
    data = retryQuestion(data)
    data = submitQuestionAnswer(data, wrong).data
    const queued = data.activeSession!.retryQueue![0]
    expect(queued.scheduledIndex).toBe(index + 3)
    expect(data.activeSession!.questionPlan.slice(index + 1, index + 3)).toHaveLength(2)
    expect(data.activeSession!.questionPlan[index + 3].wordId).toBe(question.wordId)
    expect(isAppData(data)).toBe(true)
  })
  it('requires a checked choice and keeps feedback until continue', () => {
    let data = beginToday(createInitialData(), '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    const question = data.activeSession!.questionPlan[0]
    expect(question.type).toBe('image-word')
    const wrong = question.optionIds!.find(item => item !== question.correctAnswer)!
    expect(() => submitQuestionAnswer(data, 'not-an-option')).toThrow()
    data = submitQuestionAnswer(data, wrong).data
    expect(data.activeSession?.questionFeedback).toBe('retry')
    expect(data.activeSession?.wrongCount).toBe(0)
    expect(data.activeSession?.currentQuestionIndex).toBe(0)
    data = JSON.parse(JSON.stringify(data)) as typeof data
    expect(isAppData(data)).toBe(true)
    data = retryQuestion(data)
    expect(data.activeSession?.questionFeedback).toBeUndefined()
    data = submitQuestionAnswer(data, wrong).data
    expect(data.activeSession?.questionFeedback).toBe('reveal')
    expect(data.activeSession?.wrongCount).toBe(1)
    data = continueQuestion(data)
    expect(data.activeSession?.currentQuestionIndex).toBe(1)
    expect(data.activeSession?.questionFeedback).toBeUndefined()
    data = submitQuestionAnswer(data, data.activeSession!.questionPlan[1].correctAnswer).data
    expect(data.activeSession?.questionFeedback).toBe('correct')
    expect(data.activeSession?.currentQuestionIndex).toBe(1)
    data = continueQuestion(data)
    expect(data.activeSession?.currentQuestionIndex).toBe(2)
  })
  it('records each automatic pronunciation attempt once and accepts older sessions', () => {
    const data = beginToday(createInitialData(), '2026-10-05')
    const wordId = data.activeSession!.newWordIds[0]
    delete data.activeSession!.autoPlayedWordIds
    expect(isAppData(data)).toBe(true)
    const played = markWordAutoPlayed(data, wordId)
    expect(played.activeSession?.autoPlayedWordIds).toEqual([wordId])
    expect(markWordAutoPlayed(played, wordId)).toBe(played)
    expect(markWordAutoPlayed(played, 'other')).toBe(played)
  })
  it('fixes the question plan, survives serialization, and prevents duplicate rewards', () => {
    const date = '2026-10-05'
    let data = beginToday(createInitialData(), date)
    const sessionId = data.activeSession?.id
    const questionIds = data.activeSession?.questionPlan.map(item => item.id)
    expect(data.activeSession?.newWordIds).toHaveLength(5)
    expect(data.activeSession?.questionPlan.some(item => item.type === 'adventure')).toBe(true)
    expect(data.activeSession?.questionPlan.some(item => item.type === 'sentence')).toBe(true)
    for (const id of data.activeSession!.newWordIds) {
      const exercises = data.activeSession!.questionPlan.filter(item => item.wordId === id).map(exerciseType)
      expect(exercises.some(type => ['image-word', 'chinese-word'].includes(type))).toBe(true)
      expect(exercises.some(type => ['listen-image', 'listen-word'].includes(type))).toBe(true)
    }
    expect(data.activeSession?.questionPlan.length).toBeLessThanOrEqual(18)
    const core = data.activeSession!.questionPlan.filter(item => item.type !== 'adventure')
    for (let index = 1; index < core.length; index++) {
      expect(core[index].wordId, `Repeated target at ${index}`).not.toBe(core[index - 1].wordId)
      if (index >= 2) expect([core[index - 2].type, core[index - 1].type, core[index].type], `Repeated format at ${index}`).not.toEqual([core[index].type, core[index].type, core[index].type])
    }
    expect(data.activeSession?.questionPlan.some(item => item.optionIds && item.optionIds.indexOf(item.correctAnswer) > 0)).toBe(true)
    expect(beginToday(data, date).activeSession?.id).toBe(sessionId)
    data = JSON.parse(JSON.stringify(data)) as typeof data
    expect(data.activeSession?.questionPlan.map(item => item.id)).toEqual(questionIds)
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    expect(data.activeSession?.stage).toBe('imageWord')
    while (data.activeSession?.stage !== 'reward') {
      const active = data.activeSession!
      const question = active.questionPlan[active.currentQuestionIndex]
      data = answerCurrent(data, question.correctAnswer).data
    }
    expect(isAppData(data)).toBe(true)
    data = claimReward(data)
    expect(data.userProgress.coins).toBe(20)
    expect(data.userProgress.stars).toBe(3)
    expect(data.petState.egg.progress).toBe(1)
    expect(data.userProgress.completedUnitIds).toContain('demo-animals')
    expect(() => claimReward(data)).toThrow()
    expect(data.activeSession).toBeUndefined()
    expect(data.sessionHistory.at(-1)?.id).toBe(sessionId)
    expect(beginToday(data, date).activeSession?.id).not.toBe(sessionId)
  })

  it('lets a child retry and schedules a wrong answer for tomorrow', () => {
    let data = beginToday(createInitialData(), '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    const question = data.activeSession!.questionPlan[0]
    const wrong = answerCurrent(data, 'wrong-answer')
    expect(wrong.correct).toBe(false)
    expect(wrong.data.activeSession?.currentQuestionIndex).toBe(0)
    expect(wrong.data.activeSession?.wrongCount).toBe(1)
    const retried = answerCurrent(wrong.data, question.correctAnswer)
    expect(retried.correct).toBe(true)
    expect(retried.data.wordProgress[question.wordId!].nextReviewAt).toBe('2026-10-06')
  })

  it('remembers the first automatic listening prompt', () => {
    let data = beginToday(createInitialData(), '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    while (data.activeSession?.stage !== 'listen') data = answerCurrent(data, data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex].correctAnswer).data
    const questionId = data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex].id
    expect(data.activeSession?.stage).toBe('listen')
    data = markQuestionAutoPlayed(data, questionId)
    expect(data.activeSession?.autoPlayedQuestionIds).toContain(questionId)
    expect(markQuestionAutoPlayed(data, questionId)).toBe(data)
    expect(isAppData(JSON.parse(JSON.stringify(data)))).toBe(true)
  })

  it('unlocks the next unit and keeps the first pet after hatching', () => {
    let data = createInitialData()
    data = createUnit(data, 'demo-course', 'Unit 2', 'forest')
    const secondId = data.courses[0].unitIds[1]
    data = addWords(data, secondId, [{ english: 'tree', chinese: '树' }])
    data = editUnit(data, secondId, 'Unit 2', 'forest', 'ready')
    data.petState.egg.progress = 6
    data = beginToday(data, '2026-10-05')
    for (let index = 0; index < 5; index++) data = advanceLearn(data)
    while (data.activeSession?.stage !== 'reward') {
      const session = data.activeSession!
      data = answerCurrent(data, session.questionPlan[session.currentQuestionIndex].correctAnswer).data
    }
    data = claimReward(data)
    expect(data.userProgress.activeUnitId).toBe(secondId)
    expect(data.petState.egg.status).toBe('ready')
    data = hatchPet(data)
    const reloaded = JSON.parse(JSON.stringify(data)) as typeof data
    expect(reloaded.petState.egg.status).toBe('hatched')
    expect(reloaded.petState.activePetId).toBe('xiaobai')
    expect(reloaded.petState.egg.progress).toBe(7)
  })

  it('skips picture games without media and builds sentence games from words', () => {
    let data = createCourse(createInitialData(), '学校教材')
    const courseId = data.userProgress.activeCourseId!
    data = createUnit(data, courseId, 'Unit 1', 'school')
    const unitId = data.userProgress.activeUnitId!
    data = addWords(data, unitId, [{ english: 'pen', chinese: '钢笔' }, { english: 'book', chinese: '书' }])
    data = editUnit(data, unitId, 'Unit 1', 'school', 'ready')
    data = beginToday(data, '2026-10-05')
    expect(data.activeSession?.questionPlan.some(item => ['listen-image', 'image-word'].includes(item.type))).toBe(false)
    expect(data.activeSession?.questionPlan.some(item => item.type === 'sentence')).toBe(true)
    expect(data.activeSession?.questionPlan.length).toBeGreaterThan(0)
    data = advanceLearn(advanceLearn(data))
    expect(data.activeSession?.stage).toBe('imageWord')
    expect(isAppData(data)).toBe(true)
  })

  it('uses local review intervals and caps same-day mastery', () => {
    expect([0, 1.6, 2.6, 3.6, 5].map(reviewInterval)).toEqual([1, 2, 3, 7, 14])
    let progress = undefined
    for (let index = 0; index < 6; index++) progress = updateWordProgress(progress, 'word', 'spell', true, '2026-10-05')
    expect(progress!.spelling).toBe(1.5)
    progress = updateWordProgress(progress, 'word', 'spell', false, '2026-10-05')
    progress = updateWordProgress(progress, 'word', 'spell', true, '2026-10-05')
    expect(progress!.dailySkillEvidence['2026-10-05'].gain.spelling).toBe(1.5)
    expect(progress!.nextReviewAt).toBe('2026-10-06')
    expect(addLocalDays('2026-10-05', 1)).toBe('2026-10-06')
    const data = createInitialData()
    data.wordProgress['demo-cat'] = { ...createWordSkillProgress('demo-cat'), mastery: 1, correctCount: 1, firstLearnedAt: '2026-10-04', nextReviewAt: '2026-10-05' }
    expect(prepareToday(data, '2026-10-05')?.reviewWordIds).toContain('demo-cat')
  })
})
