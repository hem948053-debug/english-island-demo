import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { describe, expect, it } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import type { AppData } from '../../types/app'
import type { Word } from '../../types/content'
import type { Question } from '../../types/learning'
import { isAppData } from '../../utils/validation'
import { multiSessionFixture } from '../../testing/multiSessionFixture'
import { canSubmitQuestionAnswer } from '../questionService'
import { advanceLearn, beginSession, claimReward, continueQuestion } from '../sessionService'
import { createWordSkillProgress, learningStage, overallMastery } from './masteryEngine'
import { createQuestionPlan } from './questionEngine'
import { buildWordQuestion, exerciseType, rankedDistractors } from './questionFactory'
import { skillWeights } from './skillEvidence'

const date = '2026-10-08'
function skills(data: AppData, wordId: string, meaning: number, listening: number, spelling: number, sentence: number) {
  const progress = { ...createWordSkillProgress(wordId), meaning, listening, spelling, sentence, firstSeenAt: '2026-10-01', firstLearnedAt: '2026-10-01' }
  progress.overallMastery = overallMastery(progress)
  progress.stage = learningStage(progress, date)
  data.wordProgress[wordId] = progress
}
function assertOrder(plan: Question[]) {
  expect(plan.length).toBeGreaterThan(0)
  expect(new Set(plan.map(item => item.id)).size).toBe(plan.length)
  for (let index = 1; index < plan.length; index++) {
    expect(plan[index].wordId, `target at ${index}`).not.toBe(plan[index - 1].wordId)
    if (index >= 2) expect([plan[index - 2], plan[index - 1], plan[index]].map(exerciseType), `format at ${index}`)
      .not.toEqual(Array(3).fill(exerciseType(plan[index])))
  }
}

describe('adaptive QuestionEngine', () => {
  it('prioritizes rabbit listening, cat meaning and dog spelling independently', () => {
    const data = createInitialData()
    skills(data, 'demo-rabbit', 4, 1.5, 2, 2.5)
    skills(data, 'demo-cat', 0.5, 4, 3, 3)
    skills(data, 'demo-dog', 4, 4, 0.5, 3)
    const plan = createQuestionPlan(data, 'demo-animals', [], ['demo-rabbit', 'demo-cat', 'demo-dog'], date)
    assertOrder(plan.questions)
    expect(plan.questions.filter(item => item.wordId === 'demo-rabbit')[0].type).toBe('listen-word')
    expect(skillWeights(plan.questions.filter(item => item.wordId === 'demo-cat')[0])).toHaveProperty('meaning')
    expect(skillWeights(plan.questions.filter(item => item.wordId === 'demo-dog')[0])).toHaveProperty('spelling')
    expect(plan.questions.length).toBeLessThanOrEqual(10)
  })

  it('guarantees meaning and listening practice for all five new words within 18 questions', () => {
    const data = createInitialData()
    const ids = data.units[0].wordIds
    const plan = createQuestionPlan(data, 'demo-animals', ids, [], date)
    expect(plan.warnings).toEqual([])
    assertOrder(plan.questions)
    expect(plan.questions.length).toBeGreaterThanOrEqual(12)
    expect(plan.questions.length).toBeLessThanOrEqual(18)
    for (const id of ids) {
      const exercises = plan.questions.filter(item => item.wordId === id)
      expect(exercises.some(item => skillWeights(item).meaning)).toBe(true)
      expect(exercises.some(item => skillWeights(item).listening)).toBe(true)
    }
  })

  it('fits five new plus eight distinct review words and covers the entire plan without repeated neighbors', () => {
    const data = multiSessionFixture()
    const fresh = data.units[0].wordIds.slice(10)
    const review = data.units[0].wordIds.slice(0, 8)
    for (const id of review) skills(data, id, 2, 2, 1, 1)
    const plan = createQuestionPlan(data, 'demo-animals', fresh, review, date)
    expect(plan.questions.length).toBeLessThanOrEqual(18)
    assertOrder(plan.questions)
    for (const id of [...fresh, ...review]) expect(plan.questions.some(item => item.wordId === id)).toBe(true)
    for (const id of fresh) {
      expect(plan.questions.some(item => item.wordId === id && skillWeights(item).meaning)).toBe(true)
      expect(plan.questions.some(item => item.wordId === id && skillWeights(item).listening)).toBe(true)
    }
  })

  it('keeps a usable sequence across mixed strengths and small/large lesson target sets', () => {
    for (const newCount of [1, 2, 5]) for (const reviewCount of [1, 3, 8]) {
      const data = multiSessionFixture()
      const ids = data.units[0].wordIds
      const fresh = ids.slice(10, 10 + newCount)
      const review = ids.slice(0, reviewCount)
      for (const [index, id] of review.entries()) {
        const strengths = [4, 4, 4, 4]
        strengths[index % 4] = 0.5
        skills(data, id, strengths[0], strengths[1], strengths[2], strengths[3])
      }
      const plan = createQuestionPlan(data, 'demo-animals', fresh, review, date)
      assertOrder(plan.questions)
      expect(plan.questions.length).toBeLessThanOrEqual(18)
      for (const id of [...fresh, ...review]) expect(plan.questions.some(item => item.wordId === id)).toBe(true)
    }
  })

  it('increases recent-error priority, observes the Unit learning objectives and recorded type history', () => {
    const data = createInitialData()
    for (const id of ['demo-rabbit', 'demo-cat']) skills(data, id, 3, 3, 3, 3)
    data.units[0].learningObjectives = ['练习拼写']
    let result = createQuestionPlan(data, 'demo-animals', [], ['demo-rabbit', 'demo-cat'], date)
    expect(result.decisions.find(item => item.wordId === 'demo-rabbit')?.skill).toBe('spelling')
    data.wordProgress['demo-rabbit'].recentErrors.push({ evidenceId: 'listen-error', questionId: 'listen-error', skill: 'listening',
      date, attemptNumber: 2, hintUsed: false, answeredAt: `${date}T04:00:00Z` })
    result = createQuestionPlan(data, 'demo-animals', [], ['demo-rabbit', 'demo-cat'], date)
    expect(result.decisions.find(item => item.wordId === 'demo-rabbit')).toMatchObject({ skill: 'listening', reason: '最近listening错误' })
    const first = result.decisions.find(item => item.wordId === 'demo-rabbit')!
    const sessionData = beginSession(data, date, { type: 'review', wordIds: ['demo-rabbit', 'demo-cat'] })
    const session = sessionData.activeSession!
    const listeningQuestion = session.questionPlan.find(item => item.type === 'listen-word' && item.wordId === 'demo-rabbit')!
    session.answers = Array.from({ length: 8 }, (_, index) => ({ questionId: listeningQuestion.id, wordId: 'demo-rabbit', questionType: 'listen-word', skill: 'listening',
      correct: true, answer: listeningQuestion.correctAnswer, answeredAt: `${date}T04:00:00Z`, attemptNumber: index + 1, hintUsed: false, evidenceId: `history:${index}` }))
    const repeated = createQuestionPlan(sessionData, 'demo-animals', [], ['demo-rabbit', 'demo-cat'], date)
    expect(repeated.decisions.find(item => item.wordId === 'demo-rabbit' && item.exercise === first.exercise)?.priority ?? -Infinity).toBeLessThan(first.priority)
  })

  it('uses recalling-stage text clues instead of another image when meaning is strong', () => {
    const data = createInitialData()
    skills(data, 'demo-rabbit', 3, 4, 4, 4)
    skills(data, 'demo-cat', 4, 4, 4, 4)
    const plan = createQuestionPlan(data, 'demo-animals', [], ['demo-rabbit', 'demo-cat'], date)
    expect(plan.questions.find(item => item.wordId === 'demo-rabbit')?.type).toBe('chinese-word')
  })

  it('uses two pictured alternatives when only two images exist, and text when none exist', () => {
    const data = multiSessionFixture()
    const ids = data.units[0].wordIds.slice(5, 10)
    for (const id of ids) data.words.find(item => item.id === id)!.imageMediaId = id === ids[0] || id === ids[1] ? `media:${id}` : undefined
    data.words = data.words.filter(item => !item.id.startsWith('demo-'))
    data.units[0].wordIds = data.words.map(item => item.id)
    let plan = createQuestionPlan(data, 'demo-animals', ids, [], date)
    assertOrder(plan.questions)
    for (const question of plan.questions.filter(item => exerciseType(item) === 'listen-image')) expect(question.optionIds).toHaveLength(2)
    data.words.forEach(word => { delete word.imageMediaId })
    plan = createQuestionPlan(data, 'demo-animals', ids, [], date)
    assertOrder(plan.questions)
    expect(plan.questions.some(item => ['image-word', 'listen-image'].includes(exerciseType(item)))).toBe(false)
    for (const id of ids) {
      expect(plan.questions.some(item => item.wordId === id && item.type === 'chinese-word')).toBe(true)
      expect(plan.questions.some(item => item.wordId === id && item.type === 'listen-word')).toBe(true)
    }
  })

  it('ranks distractors by Unit, then type, then learned words; excludes unknown unrelated words and duplicate spellings', () => {
    const data = createInitialData()
    const target = data.words[0]
    data.units.push({ ...structuredClone(data.units[0]), id: 'other', theme: 'school', wordIds: [], sentencePatternIds: [] })
    data.courses[0].unitIds.push('other')
    const extra: Word[] = [
      { ...target, id: 'animal', english: 'panda', unitId: 'other', wordType: 'animal' },
      { ...target, id: 'learned', english: 'pencil', unitId: 'other', wordType: 'school' },
      { ...target, id: 'unlearned', english: 'ruler', unitId: 'other', wordType: 'school' },
      { ...target, id: 'duplicate', english: 'cat', unitId: 'other', wordType: 'animal' },
    ]
    data.words.push(...extra); data.units[1].wordIds = extra.map(word => word.id)
    skills(data, 'learned', 1, 1, 0, 0)
    const ranked = rankedDistractors(data, target, data.words, date)
    expect(ranked.slice(0, 4).every(word => word.unitId === target.unitId)).toBe(true)
    expect(ranked.slice(4).map(word => word.id)).toEqual(['animal', 'learned'])
  })

  it('skips invalid cross-course references and rejects School words as Animals new content', () => {
    const data = createInitialData()
    const school = { ...data.words[0], id: 'pencil', english: 'pencil', unitId: 'school' }
    data.units.push({ ...structuredClone(data.units[0]), id: 'school', wordIds: ['pencil'], sentencePatternIds: [] })
    data.courses[0].unitIds.push('school'); data.words.push(school)
    const plan = createQuestionPlan(data, 'demo-animals', ['demo-cat', 'pencil', 'missing'], [], date)
    expect(plan.questions.some(item => item.wordId === 'pencil')).toBe(false)
    expect(plan.warnings.length).toBeGreaterThan(0)
    expect(createQuestionPlan(data, 'missing', ['demo-cat'], [], date).questions).toEqual([])
  })

  it('is deterministic, leaves data intact and preserves an active plan even when abilities change', () => {
    const data = createInitialData()
    const original = structuredClone(data)
    const first = createQuestionPlan(data, 'demo-animals', data.units[0].wordIds, [], date)
    expect(createQuestionPlan(data, 'demo-animals', data.units[0].wordIds, [], date)).toEqual(first)
    expect(data).toEqual(original)
    const started = beginSession(data, date)
    const restored = JSON.parse(JSON.stringify(started)) as AppData
    skills(restored, 'demo-rabbit', 4, 0, 2, 2)
    expect(beginSession(restored, date)).toBe(restored)
    expect(restored.activeSession!.questionPlan).toEqual(started.activeSession!.questionPlan)
    expect(isAppData(restored)).toBe(true)
  })

  it('does not invent plural milk or use long/unrelated manual sentences as word evidence', () => {
    const data = multiSessionFixture()
    const apple = data.words.find(word => word.english === 'apple')!
    const item = buildWordQuestion(data, apple, 'sentence-fill', 0)!
    expect(item.optionIds).not.toContain('milks')
    expect(item.optionIds).not.toContain('rices')
    apple.example = 'Good morning.'; apple.exampleSource = 'manual'
    expect(buildWordQuestion(data, apple, 'sentence-order', 0)).toBeUndefined()
    apple.example = 'I have a very beautiful red apple today.'
    expect(buildWordQuestion(data, apple, 'sentence-order', 0)).toBeUndefined()
  })

  it('supports all generated answer formats through checking, feedback and single reward claiming', () => {
    let data = beginSession(createInitialData(), date)
    while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
    while (data.activeSession!.stage !== 'reward') {
      const session = data.activeSession!
      const question = session.questionPlan[session.currentQuestionIndex]
      expect(canSubmitQuestionAnswer(question, question.correctAnswer)).toBe(true)
      data = submitQuestionAnswer(data, question.correctAnswer, { date }).data
      expect(data.activeSession!.questionFeedback).toBe('correct')
      data = continueQuestion(data)
    }
    data = claimReward(data, date)
    expect(data.userProgress.coins).toBe(20)
    expect(() => claimReward(data, date)).toThrow()
    expect(isAppData(data)).toBe(true)
  })
})
