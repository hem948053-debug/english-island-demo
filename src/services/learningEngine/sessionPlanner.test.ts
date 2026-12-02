import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import { finishPlannerSession, markPlannerWord, plannerDate as date, runSessionPlannerScenario, sessionPlannerFixture } from '../../testing/sessionPlannerScenario'
import { isAppData } from '../../utils/validation'
import { createStorageService, type StoragePort } from '../storageService'
import { beginSession, claimReward, markWordAutoPlayed } from '../sessionService'
import { exerciseType } from './questionFactory'
import { planSession, quickReviewWordIds } from './sessionPlanner'

describe('SessionPlanner targets and continuity', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${date}T12:00:00`)) })
  afterEach(() => vi.useRealTimers())
  it('starts with at most five Animals new words and three due words without confusing Unit ownership', () => {
    const data = sessionPlannerFixture()
    const before = structuredClone(data)
    const plan = planSession(data, date)!
    expect(plan.type).toBe('lesson')
    expect(plan.newWordIds).toEqual(['demo-cat', 'demo-dog', 'demo-bird', 'demo-fish', 'demo-rabbit'])
    expect(plan.reviewWordIds).toHaveLength(3)
    expect(plan.reviewWordIds.every(id => data.words.find(word => word.id === id)!.unitId === 'planner-school')).toBe(true)
    expect(plan.unitId).toBe('demo-animals')
    expect(data).toEqual(before)
    expect(planSession(data, date)).toEqual(plan)
  })
  it('continues the next chunk with two or three previous weak words and recent rabbit listening error first', () => {
    const data = finishPlannerSession(beginSession(sessionPlannerFixture(), date), true)
    const plan = planSession(data, date)!
    expect(plan.newWordIds).toEqual(['planner-panda', 'planner-monkey', 'planner-tiger', 'planner-elephant', 'planner-duck'])
    expect(plan.reviewWordIds).toHaveLength(3)
    expect(plan.reviewWordIds[0]).toBe('demo-rabbit')
    const session = beginSession(data, date).activeSession!
    const rabbit = session.questionPlan.find(question => question.wordId === 'demo-rabbit')!
    expect(exerciseType(rabbit)).toMatch(/listen/)
    for (const id of [...session.newWordIds, ...session.reviewWordIds]) expect(session.questionPlan.some(question => question.wordId === id)).toBe(true)
    expect(session.questionPlan.length).toBeLessThanOrEqual(18)
  })
  it('defaults the third session to review while an explicit fourth new lesson remains available', () => {
    let data = finishPlannerSession(beginSession(sessionPlannerFixture(), date), true)
    data = finishPlannerSession(beginSession(data, date))
    const review = planSession(data, date)!
    expect(review.type).toBe('review'); expect(review.newWordIds).toEqual([])
    expect(review.reviewWordIds[0]).toBe('demo-rabbit')
    expect(planSession(data, date, { type: 'lesson' })!.newWordIds).toHaveLength(5)
    const active = beginSession(data, date).activeSession!
    expect(active.questionPlan.length).toBeGreaterThanOrEqual(6); expect(active.questionPlan.length).toBeLessThanOrEqual(10)
    data = finishPlannerSession({ ...data, activeSession: active })
    expect(beginSession(data, date, { type: 'lesson' }).activeSession!.newWordIds).toHaveLength(5)
  })
  it('uses a soft daily limit even with only one prior completion and never blocks explicit new learning', () => {
    const data = sessionPlannerFixture()
    data.dailyStats[date] = { date, sessionsCompleted: 1, newWordsLearned: 10, reviewWordsCompleted: 0, questionsCompleted: 0, studyMinutes: 0 }
    expect(planSession(data, date)?.type).toBe('review')
    expect(planSession(data, date, { type: 'lesson' })?.newWordIds).toHaveLength(5)
  })
  it('returns a new lesson when the recommended review has no eligible words', () => {
    const data = sessionPlannerFixture()
    for (const id of data.units[1].wordIds) markPlannerWord(data, id, 4, '2026-11-01')
    data.dailyStats[date] = { date, sessionsCompleted: 2, newWordsLearned: 10, reviewWordsCompleted: 0, questionsCompleted: 0, studyMinutes: 0 }
    expect(planSession(data, date)?.type).toBe('lesson')
    expect(planSession(data, date, { type: 'review' })).toBeNull()
  })
  it('respects current lesson unlock order and rejects invalid Unit, course, draft and conflicting references', () => {
    const data = sessionPlannerFixture()
    for (const request of [{ lessonId: 'demo-animals:lesson:2' }, { unitId: 'unknown' },
      { unitId: 'planner-school', lessonId: 'demo-animals:lesson:1' }, { type: 'lesson' as const, unitId: 'planner-school' },
      { type: 'lesson' as const, wordIds: ['planner-pen'] }]) expect(planSession(data, date, request)).toBeNull()
    data.units[1].status = 'draft'
    expect(planSession(data, date, { type: 'practice', unitId: 'planner-school' })).toBeNull()
    expect(planSession(data, 'invalid-date')).toBeNull()
    expect(planSession({ ...data, courses: [] }, date)).toBeNull()
  })
  it('restores active session, question plan and playback markers rather than starting a parallel mode', () => {
    let data = beginSession(sessionPlannerFixture(), date)
    data = markWordAutoPlayed(data, data.activeSession!.newWordIds[0])
    let raw: string | null = null
    const storage: StoragePort = { getItem: () => raw, setItem: (_key, value) => { raw = value }, removeItem: () => { raw = null } }
    const port = createStorageService(storage); port.save(data)
    const restored = port.load()
    expect(restored.status).toBe('ready')
    if (restored.status !== 'ready') return
    expect(beginSession(restored.data, '2026-10-09', { type: 'unit-review', unitId: 'planner-school' })).toBe(restored.data)
    expect(restored.data.activeSession).toEqual(data.activeSession)
  })
  it('supports partially seen lesson chunks without reintroducing seen words or skipping the remaining chunk', () => {
    const data = sessionPlannerFixture()
    markPlannerWord(data, 'demo-cat'); markPlannerWord(data, 'demo-dog')
    const plan = planSession(data, date, { type: 'lesson' })!
    expect(plan.newWordIds).toEqual(['demo-bird', 'demo-fish', 'demo-rabbit'])
    expect(plan.reviewWordIds).toContain('demo-cat'); expect(plan.reviewWordIds).toContain('demo-dog')
    expect(plan.lessonId).toBe('demo-animals:lesson:1')
  })
})

describe('Quick Review, Free Practice and Unit Review', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${date}T12:00:00`)) })
  afterEach(() => vi.useRealTimers())
  it('automatically reviews only learned due/weak/recent-error words, with today error above old due words', () => {
    const data = sessionPlannerFixture()
    for (const word of data.words) markPlannerWord(data, word.id, 4, '2026-11-01')
    data.wordProgress['demo-rabbit'].lastWrongAt = date
    data.wordProgress['demo-cat'].nextReviewAt = '2026-10-02'
    data.wordProgress['demo-dog'].listening = 1
    data.wordProgress['demo-bird'].sentence = 2
    data.wordProgress['demo-bird'].recentErrors = [{ questionId: 'old-error', evidenceId: 'old-error', date: '2026-10-05', answeredAt: '2026-10-05T12:00:00', skill: 'sentence', attemptNumber: 1, hintUsed: false }]
    const plan = planSession(data, date, { type: 'review' })!
    expect(plan.newWordIds).toEqual([])
    expect(plan.reviewWordIds).toEqual(['demo-rabbit', 'demo-cat', 'demo-bird', 'demo-dog'])
    expect(plan.reviewWordIds).not.toContain('demo-fish')
  })
  it('does not requeue strong words already reviewed today or pad with mastered not-due words', () => {
    const data = sessionPlannerFixture()
    for (const id of data.units[1].wordIds) { markPlannerWord(data, id, 4, date); data.wordProgress[id].lastReviewedAt = date }
    expect(planSession(data, date, { type: 'review' })).toBeNull()
    expect(planSession(data, date, { type: 'practice', unitId: 'planner-school' })?.reviewWordIds).toHaveLength(5)
    expect(quickReviewWordIds(data, 'invalid', data.words)).toEqual([])
  })
  it('permits explicit targeted learned review and deduplicates/filter invalid or unseen choices', () => {
    const data = sessionPlannerFixture()
    const plan = planSession(data, date, { type: 'review', wordIds: ['planner-pen', 'planner-pen', 'missing', 'demo-cat'] })!
    expect(plan.reviewWordIds).toEqual(['planner-pen'])
    expect(planSession(data, date, { type: 'review', wordIds: [] })).toBeNull()
    expect(planSession(data, date, { type: 'review', unitId: 'demo-animals', wordIds: ['planner-pen'] })).toBeNull()
  })
  it('limits explicit practice and unit review to the selected ready Unit and already seen words', () => {
    const data = sessionPlannerFixture(); markPlannerWord(data, 'demo-cat')
    for (const type of ['practice', 'unit-review'] as const) {
      const plan = planSession(data, date, { type, unitId: 'demo-animals' })!
      expect(plan.newWordIds).toEqual([]); expect(plan.reviewWordIds).toEqual(['demo-cat'])
      expect(plan.lessonId).toBeUndefined()
      expect(planSession(data, date, { type, unitId: 'demo-animals', wordIds: ['planner-pen', 'demo-cat'] })!.reviewWordIds).toEqual(['demo-cat'])
      expect(planSession(createInitialData(), date, { type })).toBeNull()
    }
  })
  it('replays a completed station as practice, without unlocking unseen future lessons', () => {
    const data = sessionPlannerFixture()
    const plan = planSession(data, date, { lessonId: 'planner-school:lesson:1' })!
    expect(plan).toMatchObject({ type: 'practice', unitId: 'planner-school', newWordIds: [] })
    expect(planSession(data, date, { type: 'practice', lessonId: 'demo-animals:lesson:3' })).toBeNull()
  })
  it('rotates large Unit practice pools so the next session includes previously unpractised words', () => {
    const data = sessionPlannerFixture()
    for (const id of data.units[0].wordIds) markPlannerWord(data, id, 3)
    const started = beginSession(data, date, { type: 'practice', unitId: 'demo-animals' })
    expect(started.activeSession!.reviewWordIds).toHaveLength(8)
    const first = new Set(started.activeSession!.reviewWordIds)
    const finished = finishPlannerSession(started)
    const next = planSession(finished, date, { type: 'practice', unitId: 'demo-animals' })!
    expect(next.reviewWordIds.slice(0, 7).every(id => !first.has(id))).toBe(true)
  })
  it('prioritizes up to three weak targets in Unit Review and rotates the rest within that Unit', () => {
    const data = sessionPlannerFixture()
    for (const id of data.units[0].wordIds) markPlannerWord(data, id, 3)
    data.wordProgress['planner-mouse'].lastWrongAt = date
    const plan = planSession(data, date, { type: 'unit-review', unitId: 'demo-animals' })!
    expect(plan.reviewWordIds[0]).toBe('planner-mouse'); expect(plan.reviewWordIds).toHaveLength(8)
    expect(plan.reviewWordIds.every(id => data.words.find(word => word.id === id)!.unitId === 'demo-animals')).toBe(true)
    const session = beginSession(data, date, { type: 'unit-review', unitId: 'demo-animals' }).activeSession!
    expect(session.type).toBe('unit-review'); expect(session.questionPlan.length).toBeLessThanOrEqual(10)
  })
  it('updates practice ability and history without changing textbook completion or the active Unit', () => {
    const data = sessionPlannerFixture()
    // Even when old known words exist but completion flags are missing, practice must not fill them in.
    data.userProgress.completedLessonIds = []; data.userProgress.completedUnitIds = []; data.userProgress.activeUnitId = 'planner-school'
    const progress = structuredClone(data.userProgress)
    const before = data.wordProgress['planner-pen'].overallMastery
    const result = finishPlannerSession(beginSession(data, date, { type: 'practice', unitId: 'planner-school' }))
    expect(result.wordProgress['planner-pen'].overallMastery).toBeGreaterThan(before)
    expect(result.userProgress.completedLessonIds).toEqual(progress.completedLessonIds)
    expect(result.userProgress.completedUnitIds).toEqual(progress.completedUnitIds)
    expect(result.userProgress.activeUnitId).toBe(progress.activeUnitId)
    expect(result.userProgress.coins).toBe(5)
    expect(result.sessionHistory.at(-1)!.type).toBe('practice')
  })
  it('never creates an empty practice session that can immediately grant rewards', () => {
    const data = createInitialData()
    data.units[0].wordIds = [data.words[0].id]; data.words = [data.words[0]]
    data.words[0].english = 'x'; data.words[0].example = 'Good morning.'; data.words[0].exampleSource = 'manual'
    markPlannerWord(data, data.words[0].id)
    expect(beginSession(data, date, { type: 'practice' })).toBe(data)
    expect(() => claimReward(data, date)).toThrow()
  })
  it('keeps six completed sessions, light reward limits, once-daily egg growth and next-day review', () => {
    const result = runSessionPlannerScenario()
    const data = result.finalData
    expect(result.steps.map(step => step.type)).toEqual(['lesson', 'lesson', 'review', 'lesson', 'practice', 'unit-review'])
    expect(result.textbookPreserved).toBe(true); expect(result.practiceProgressPreserved).toBe(true)
    expect(result.explicitNewStillAvailable).toBe(true)
    expect(data.sessionHistory).toHaveLength(6)
    expect(data.dailyStats[date].sessionsCompleted).toBe(6)
    expect(data.dailyStats[date].newWordsLearned).toBe(15)
    expect(data.petState.egg.progress).toBe(1); expect(data.rewardLedger.eggDates).toEqual([date])
    expect(data.userProgress.coins).toBe(75); expect(data.userProgress.stars).toBe(12)
    expect(data.rewardLedger.reviewKeys).toHaveLength(3)
    expect(result.nextDayReview!.reviewWordIds).toContain('demo-rabbit')
    expect(isAppData(JSON.parse(JSON.stringify(data)))).toBe(true)
    expect(() => claimReward(data, date)).toThrow()
  })
})
