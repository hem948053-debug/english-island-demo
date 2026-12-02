import { submitHeardAnswer as submitQuestionAnswer } from '../testing/heardAudioFixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppData } from '../types/app'
import { multiSessionFixture } from '../testing/multiSessionFixture'
import { isAppData } from '../utils/validation'
import { advanceLearn, beginSession, claimReward, continueQuestion, markWordAutoPlayed, prepareToday, retryQuestion, sessionReward } from './sessionService'
import { migrateStorage } from './migrationService'
import { parseBackup } from './backupService'
import { buildQuestionPlan } from './questionService'
import { createWordSkillProgress } from './learningEngine/masteryEngine'

const date = '2026-10-06'
function finish(input: AppData, wrongFirst = false) {
  let data = input
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data)
  if (wrongFirst) {
    const question = data.activeSession!.questionPlan[0]
    const wrong = question.optionIds!.find(answer => answer !== question.correctAnswer)!
    data = submitQuestionAnswer(data, wrong).data
    data = retryQuestion(data)
    data = submitQuestionAnswer(data, wrong).data
    data = continueQuestion(data)
  }
  while (data.activeSession!.stage !== 'reward') {
    const session = data.activeSession!
    data = submitQuestionAnswer(data, session.questionPlan[session.currentQuestionIndex].correctAnswer).data
    data = continueQuestion(data)
  }
  return claimReward(data, date)
}

describe('multiple learning sessions', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${date}T12:00:00`)) })
  afterEach(() => { vi.useRealTimers() })
  it('completes three same-day sessions with correct progress, weak review, rewards and persisted stats', () => {
    let data = beginSession(multiSessionFixture(), date)
    const first = data.activeSession!
    expect(beginSession(data, date, { type: 'review' })).toBe(data)
    data = finish(data, true)
    expect(data.activeSession).toBeUndefined()
    expect(data.sessionHistory).toHaveLength(1)
    const missed = first.questionPlan[0].wordId!
    data = beginSession(data, date)
    expect(data.activeSession!.newWordIds).toEqual(['qa-pencil', 'qa-book', 'qa-ruler', 'qa-desk', 'qa-bag'])
    expect(data.activeSession!.reviewWordIds).toContain(missed)
    expect(data.activeSession!.reviewWordIds.length).toBeLessThanOrEqual(3)
    for (const id of data.activeSession!.reviewWordIds) expect(data.activeSession!.questionPlan.some(question => question.wordId === id)).toBe(true)
    data = finish(data)
    expect(data.dailyStats[date].newWordsLearned).toBe(10)
    expect(prepareToday(data, date, { type: 'lesson' })?.newWordIds).toHaveLength(5)
    expect(prepareToday(data, date, { type: 'review' })?.reviewWordIds[0]).toBe(missed)
    data = finish(beginSession(data, date, { type: 'review' }))
    expect(data.userProgress.stars).toBe(7)
    expect(data.userProgress.coins).toBe(45)
    expect(data.petState.egg.progress).toBe(1)
    expect(data.rewardLedger.eggDates).toEqual([date])
    expect(data.dailyStats[date].sessionsCompleted).toBe(3)
    expect(data.dailyStats[date].newWordsLearned).toBe(10)
    expect(data.sessionHistory).toHaveLength(3)
    expect(data.userProgress.completedLessonIds).toEqual(['demo-animals:lesson:1', 'demo-animals:lesson:2'])
    expect(data.userProgress.completedUnitIds).not.toContain('demo-animals')
    const restored = migrateStorage(JSON.parse(JSON.stringify(data))) as AppData
    expect(isAppData(restored)).toBe(true)
    expect(restored.dailyStats).toEqual(data.dailyStats)
    expect(() => claimReward(restored, date)).toThrow()
  })

  it('allows new content after the daily recommendation and unlocks the next chunk only after completion', () => {
    let data = multiSessionFixture()
    expect(beginSession(data, date, { lessonId: 'demo-animals:lesson:2' })).toBe(data)
    data = finish(beginSession(data, date))
    data = finish(beginSession(data, date))
    data = finish(beginSession(data, date, { type: 'lesson' }))
    expect(data.dailyStats[date].newWordsLearned).toBe(15)
    expect(data.userProgress.completedUnitIds).toContain('demo-animals')
    expect(prepareToday(data, date, { type: 'lesson' })).toBeNull()
    expect(data.userProgress.coins).toBe(60)
    expect(data.petState.egg.progress).toBe(1)
  })

  it('does not farm identical review content or replay first-clear rewards; caps daily review rewards', () => {
    let data = finish(beginSession(multiSessionFixture(), date))
    data = finish(beginSession(data, date, { type: 'practice', lessonId: 'demo-animals:lesson:1' }))
    expect(data.userProgress.coins).toBe(25)
    data = finish(beginSession(data, date, { type: 'practice', lessonId: 'demo-animals:lesson:1' }))
    expect(data.userProgress.coins).toBe(25)
    const ids = data.units[0].wordIds.slice(0, 5)
    for (const id of ids) data = finish(beginSession(data, date, { type: 'review', wordIds: [id] }))
    expect(data.userProgress.coins).toBe(35)
    expect(data.userProgress.stars).toBe(6)
    expect(data.petState.egg.progress).toBe(1)
    vi.setSystemTime(new Date('2026-10-07T12:00:00'))
    data = beginSession(data, '2026-10-07', { type: 'review', wordIds: ids })
    while (data.activeSession!.stage !== 'reward') {
      const session = data.activeSession!
      data = submitQuestionAnswer(data, session.questionPlan[session.currentQuestionIndex].correctAnswer).data
      data = continueQuestion(data)
    }
    data = claimReward(data, '2026-10-07')
    expect(data.petState.egg.progress).toBe(2)
    expect(data.userProgress.coins).toBe(40)
  })

  it('keeps active question and auto-play markers on refresh and prevents parallel sessions', () => {
    let data = beginSession(multiSessionFixture(), date)
    data = markWordAutoPlayed(data, data.activeSession!.newWordIds[0])
    const restored = migrateStorage(JSON.parse(JSON.stringify(data))) as AppData
    expect(beginSession(restored, date, { type: 'practice' })).toBe(restored)
    expect(restored.activeSession).toEqual(data.activeSession)
    expect(markWordAutoPlayed(restored, restored.activeSession!.newWordIds[0])).toBe(restored)
    expect(isAppData(restored)).toBe(true)
  })

  it('covers every one of 5 new and 8 due words without a long session', () => {
    const data = multiSessionFixture()
    for (const id of data.units[0].wordIds.slice(0, 8)) data.wordProgress[id] = { ...createWordSkillProgress(id), mastery: 1, correctCount: 1, firstLearnedAt: '2026-10-01', nextReviewAt: date }
    // Completed first chunk; second chunk still introduces only its two remaining new words.
    data.userProgress.completedLessonIds.push('demo-animals:lesson:1')
    const plan = buildQuestionPlan(data, data.units[0].id, data.units[0].wordIds.slice(10), data.units[0].wordIds.slice(0, 8))
    expect(plan.length).toBeLessThanOrEqual(18)
    expect(plan.length).toBeGreaterThanOrEqual(12)
    for (const id of [...data.units[0].wordIds.slice(10), ...data.units[0].wordIds.slice(0, 8)]) expect(plan.some(question => question.wordId === id)).toBe(true)
    const session = beginSession(data, date).activeSession!
    expect(session.newWordIds.length).toBeLessThanOrEqual(5)
    expect(session.reviewWordIds.length).toBeLessThanOrEqual(8)
  })

  it('migrates old active and completed data and media references without granting rewards', () => {
    let data = beginSession(multiSessionFixture(), date)
    data = markWordAutoPlayed(data, data.activeSession!.newWordIds[0])
    data.words[0].imageMediaId = 'existing-image'
    const legacy = { ...data, schemaVersion: 1, dailySession: data.activeSession, activeSession: undefined, sessionHistory: undefined, dailyStats: undefined, rewardLedger: undefined }
    const oldSession = legacy.dailySession as unknown as Record<string, unknown>
    for (const field of ['type', 'status', 'startedAt', 'lessonId', 'firstTimeLessonCompletion']) delete oldSession[field]
    const migrated = migrateStorage(legacy) as AppData
    expect(isAppData(migrated)).toBe(true)
    expect(migrated.words).toEqual(data.words)
    expect(migrated.userProgress).toEqual(data.userProgress)
    expect(migrated.activeSession!.autoPlayedWordIds).toEqual(data.activeSession!.autoPlayedWordIds)
    const completed = finish(data)
    const oldCompleted = { ...completed, schemaVersion: 1, dailySession: completed.sessionHistory[0], activeSession: undefined, sessionHistory: undefined, dailyStats: undefined, rewardLedger: undefined }
    const migratedCompleted = migrateStorage(oldCompleted) as AppData
    expect(isAppData(migratedCompleted)).toBe(true)
    expect(migratedCompleted.activeSession).toBeUndefined()
    expect(migratedCompleted.sessionHistory).toHaveLength(1)
    expect(migratedCompleted.userProgress).toEqual(completed.userProgress)
    expect(migratedCompleted.petState).toEqual(completed.petState)
    const replay = beginSession(migratedCompleted, date, { type: 'practice', lessonId: 'demo-animals:lesson:1' })
    expect(sessionReward(replay, replay.activeSession!, date).eggGrowth).toBe(0)
    expect(sessionReward(replay, replay.activeSession!, date).coins).toBe(5)
    const backup = parseBackup(JSON.stringify({ backupVersion: 1, exportedAt: date, appData: oldCompleted, media: [{ id: 'existing-image', type: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }] }))
    expect(backup.appData.schemaVersion).toBe(3)
  })
})
