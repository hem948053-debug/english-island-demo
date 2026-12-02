import { describe, expect, it } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import { createWordSkillProgress } from './masteryEngine'
import { mistakePool } from './mistakePool'
import { planSession, quickReviewWordIds } from './sessionPlanner'
import { learningRecommendation } from './recommendationEngine'
import { beginSession } from '../sessionService'
import { buildTextbookQuestions } from './textbookQuestions'
import { reviewCandidates } from './reviewScheduler'
import { isAppData } from '../../utils/validation'

const date = '2026-10-20'
function exemptFixture() {
  const data = createInitialData()
  for (const word of data.words) data.wordProgress[word.id] = { ...createWordSkillProgress(word.id),
    meaning: 5, listening: 5, spelling: 5, sentence: 5, overallMastery: 5, mastery: 5, stage: 'mastered',
    firstSeenAt: '2026-10-01', successfulDays: ['2026-10-01', '2026-10-03', '2026-10-05'], nextReviewAt: '2026-11-19' }
  data.userProgress.completedLessonIds = [`${data.units[0].id}:lesson:1`]
  const word = data.words[0], progress = data.wordProgress[word.id]
  word.learningPolicy = { requiredSkills: ['meaning', 'listening', 'sentence'], exemptions: { spelling: '家长确认暂不考拼写' }, rationale: '合成教学目标', confirmedAt: '2026-10-20T00:00:00Z' }
  Object.assign(progress, { spelling: 0, overallMastery: 4, testedSkills: ['meaning', 'listening', 'sentence'], lastWrongAt: date,
    mistakes: { spelling: { errorCount: 100, lastWrongAt: date, successfulReviewDays: [], resolved: false } },
    recentErrors: [{ evidenceId: 'old-spell', questionId: 'old-spell', skill: 'spelling', date, attemptNumber: 1, hintUsed: false, answeredAt: `${date}T00:00:00Z` }] })
  return { data, word, progress }
}

describe('F1: current policy governs review and recommendation without erasing history', () => {
  it('ignores exempt mistakes, dated recent errors and aggregate lastWrongAt when strong and not due', () => {
    const { data, word } = exemptFixture(), before = structuredClone(data)
    expect(mistakePool(data)).toEqual([])
    expect(quickReviewWordIds(data, date, data.words)).toEqual([])
    expect(planSession(data, date, { type: 'review' })).toBeNull()
    expect(reviewCandidates(data, date, data.courses[0].id, 'same-day')).toEqual([])
    const recommendation = learningRecommendation(data, date)
    expect([recommendation.primary, ...recommendation.alternatives].some(item => item?.request.type === 'review')).toBe(false)
    expect(data).toEqual(before)
    expect(data.wordProgress[word.id].mistakes!.spelling!.errorCount).toBe(100)
  })
  it('still reviews an exempt word when due, without claiming it was wrong today', () => {
    const { data, word, progress } = exemptFixture()
    progress.nextReviewAt = date
    expect(quickReviewWordIds(data, date, data.words)).toEqual([word.id])
    expect(learningRecommendation(data, date).primary).toMatchObject({ kind: 'review-due' })
    expect(learningRecommendation(data, date).primary!.message).not.toContain('刚才')
  })
  it('keeps required-skill errors active and reflects a later policy change immediately', () => {
    const { data, word, progress } = exemptFixture()
    progress.mistakes!.listening = { errorCount: 1, lastWrongAt: date, successfulReviewDays: [], resolved: false }
    expect(quickReviewWordIds(data, date, data.words)).toEqual([word.id])
    expect(learningRecommendation(data, date).primary).toMatchObject({ kind: 'review-weak' })
    delete progress.mistakes!.listening
    delete word.learningPolicy
    expect(quickReviewWordIds(data, date, data.words)).toEqual([word.id])
    expect(mistakePool(data).map(item => item.skill)).toEqual(['spelling'])
  })
  it('retains aggregate-only legacy errors for default four-skill courses, but does not invent a skill for partial policies', () => {
    const { data, word, progress } = exemptFixture()
    progress.mistakes = {}; progress.recentErrors = []
    expect(quickReviewWordIds(data, date, data.words)).toEqual([])
    delete word.learningPolicy; progress.spelling = 5; progress.overallMastery = 5
    expect(quickReviewWordIds(data, date, data.words)).toEqual([word.id])
  })
  it('does not let a high exempt error count outrank an active error', () => {
    const { data, word, progress } = exemptFixture()
    const other = data.words[1], second = data.wordProgress[other.id]
    progress.nextReviewAt = second.nextReviewAt = date
    second.mistakes = { listening: { errorCount: 1, lastWrongAt: date, successfulReviewDays: [], resolved: false } }
    expect(quickReviewWordIds(data, date, [word, other])).toEqual([other.id, word.id])
  })
  it('excludes exempt error counts from ties and excludes recent-only exempt errors from automatic review', () => {
    const { data, word, progress } = exemptFixture()
    const other = data.words[1], second = data.wordProgress[other.id]
    progress.lastWrongAt = '2026-10-01'; progress.recentErrors = []
    progress.mistakes!.spelling!.lastWrongAt = '2026-10-01'
    progress.mistakes!.meaning = { errorCount: 1, lastWrongAt: '2026-10-01', successfulReviewDays: [], resolved: false }
    second.mistakes = { meaning: { errorCount: 2, lastWrongAt: '2026-10-01', successfulReviewDays: [], resolved: false } }
    expect(quickReviewWordIds(data, date, [word, other])).toEqual([other.id, word.id])
    delete progress.mistakes!.meaning
    progress.mistakes = {}; progress.lastWrongAt = '2026-10-19'
    progress.recentErrors = [{ evidenceId: 'legacy-recent', questionId: 'old-q', skill: 'spelling', date: '2026-10-19', attemptNumber: 1, hintUsed: false, answeredAt: '2026-10-19T12:00:00Z' }]
    expect(quickReviewWordIds(data, date, [word])).toEqual([])
  })
  it('does not insert an exempt-only previous-session error as reinforcement for the next lesson', () => {
    const { data, word } = exemptFixture()
    const prior = beginSession(data, date, { type: 'practice', wordIds: [word.id] }).activeSession!
    prior.status = 'completed'; prior.completedAt = `${date}T00:00:00Z`
    data.sessionHistory = [prior]
    const added = data.words.map((item, index) => ({ ...item, id: `new-${index}`, order: 5 + index, learningPolicy: undefined }))
    data.words.push(...added); data.units[0].wordIds.push(...added.map(item => item.id))
    const plan = planSession(data, date, { type: 'lesson' })!
    expect(plan.newWordIds).toEqual(added.map(item => item.id))
    expect(plan.reviewWordIds).not.toContain(word.id)
  })
})

describe('F2: real textbook entry respects policy and independent knowledge goals', () => {
  function fixture() {
    const { data, word } = exemptFixture()
    data.units[0].textbook = { edition: '合成教材', bigQuestion: '合成目标', letters: ['A'],
      dialogues: [{ id: 'greeting', title: '合成问候', page: 1, source: 'practice', roleHint: '合成跟读', lines: [{ speaker: 'A', english: 'Hello!', chinese: '你好！' }] }], expansions: [], exercises: [
      { id: 'spell', section: 'vocabulary', wordId: word.id, kind: 'choice', skill: 'spelling', knowledgeId: `word:${word.id}`, source: 'practice', prompt: '选择字母', options: ['a', 'b'], answer: 'a', explanation: '合成拼写' },
      { id: 'meaning', section: 'vocabulary', wordId: word.id, kind: 'choice', skill: 'meaning', knowledgeId: `word:${word.id}`, source: 'practice', prompt: '选择词义', options: ['猫', '狗'], answer: '猫', explanation: '合成词义' },
      { id: 'letter', section: 'letters', kind: 'choice', skill: 'spelling', knowledgeId: 'letter:A', source: 'practice', prompt: '选择小写', options: ['a', 'b'], answer: 'a', explanation: '字母知识' },
      { id: 'dialogue', section: 'communication', kind: 'choice', skill: 'sentence', knowledgeId: 'dialogue:greeting', source: 'practice', prompt: '选择问候', options: ['Hello!', 'Bye!'], answer: 'Hello!', explanation: '对话知识' },
    ] }
    return { data, word }
  }
  it('filters the actual question plan and planner word targets through the same policy', () => {
    const { data, word } = fixture(), before = structuredClone(data)
    expect(isAppData(data)).toBe(true)
    expect(buildTextbookQuestions(data, word.unitId, 'vocabulary').map(q => q.textbook!.exerciseId)).toEqual(['meaning'])
    const next = beginSession(data, date, { unitId: word.unitId, textbookSection: 'vocabulary' })
    expect(next.activeSession!.questionPlan.map(q => q.textbook!.exerciseId)).toEqual(['meaning'])
    expect(next.activeSession!.reviewWordIds).toEqual([word.id])
    expect(isAppData(next)).toBe(true)
    expect(data).toEqual(before)
  })
  it('returns no session or misleading plan when every exercise in a section is exempt', () => {
    const { data, word } = fixture()
    data.units[0].textbook!.exercises = data.units[0].textbook!.exercises.filter(ex => ex.id === 'spell')
    expect(planSession(data, date, { unitId: word.unitId, textbookSection: 'vocabulary' })).toBeNull()
    expect(beginSession(data, date, { unitId: word.unitId, textbookSection: 'vocabulary' })).toBe(data)
  })
  it.each(['letters', 'communication'] as const)('retains no-wordId %s questions according to their own teaching goals', section => {
    const { data, word } = fixture()
    const session = beginSession(data, date, { unitId: word.unitId, textbookSection: section }).activeSession!
    expect(session.questionPlan).toHaveLength(1)
    expect(session.questionPlan[0].wordId).toBeUndefined()
    expect(session.reviewWordIds).toEqual([])
  })
})
