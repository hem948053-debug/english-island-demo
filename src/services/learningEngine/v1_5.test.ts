import { completedAudio } from '../../testing/heardAudioFixture'
import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { describe, expect, it } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import { isAppData } from '../../utils/validation'
import { createWordSkillProgress, recordAnswer } from './masteryEngine'
import { mistakePool } from './mistakePool'
import { addLocalDays } from '../dateService'
import { beginSession, advanceLearn, claimReward, continueQuestion, retryQuestion } from '../sessionService'
import { recordStudySeconds, studyAnalytics } from './studyAnalytics'
import { dailyLearningTasks } from './dailyTaskService'
import { LESSON_PHASES } from './lessonFlow'
import { parseBackup } from '../backupService'
import { migrateStorage } from '../migrationService'
import { multiSessionFixture } from '../../testing/multiSessionFixture'
import { buildQuestionPlan } from '../questionService'

const date = '2026-10-14'
let serial = 0
function answer(progress: ReturnType<typeof createWordSkillProgress>, day: string, correct = true, hintUsed = false, type: 'image-word' | 'listen-word' = 'image-word', attemptNumber = 1) {
  const id = `v15:${++serial}`
  return recordAnswer(progress, { audioEvidence: completedAudio(id), evidenceId: id, wordId: progress.wordId, question: { id, type }, date: day,
    correct, hintUsed, attemptNumber, answeredAt: `${day}T12:00:00Z` })
}
function strong() {
  return { ...createWordSkillProgress('demo-cat'), meaning: 4, listening: 4, spelling: 4, sentence: 4, overallMastery: 4,
    firstSeenAt: '2026-10-01', nextReviewAt: date }
}

describe('V1.5 spaced review and persistent mistakes', () => {
  it('allows at most 30 days for stable fully learned words and keeps an unlearned skill due tomorrow', () => {
    const mature = { ...strong(), meaning: 5, listening: 5, spelling: 5, sentence: 5, overallMastery: 5,
      successfulDays: ['2026-10-01', '2026-10-03', '2026-10-05'], stage: 'mastered' as const,
      reviewSchedule: { intervalDays: 14, successStreak: 4, lapses: 0, lastSuccessDate: '2026-10-01' } }
    const result = answer(mature, date)
    expect(result.nextReviewAt).toBe(addLocalDays(date, 30))
    expect(answer(result, result.nextReviewAt!).reviewSchedule?.intervalDays).toBe(30)
    const weak = answer({ ...strong(), spelling: 0, overallMastery: 3.2 }, date)
    expect(weak.nextReviewAt).toBe(addLocalDays(date, 1))
    expect(weak.reviewSchedule?.successStreak).toBe(0)
    const failed = answer(mature, date, false)
    const firstRecovery = answer(failed, addLocalDays(date, 1))
    expect(firstRecovery.stage).not.toBe('mastered')
    expect(answer(firstRecovery, addLocalDays(date, 2)).stage).toBe('mastered')
  })
  it('expands only on due independent cross-day success; same-day and early practice cannot postpone review', () => {
    let progress = answer(strong(), date)
    expect(progress.reviewSchedule?.intervalDays).toBe(2)
    const due = progress.nextReviewAt!
    progress = answer(progress, date)
    expect(progress.reviewSchedule?.successStreak).toBe(1)
    progress = answer(progress, addLocalDays(date, 1))
    expect(progress.nextReviewAt).toBe(due)
    progress = answer(progress, due)
    expect(progress.reviewSchedule?.intervalDays).toBe(4)
    progress = answer(progress, progress.nextReviewAt!)
    expect(progress.reviewSchedule?.intervalDays).toBe(7)
  })
  it('counts failures, resets to tomorrow and shortens the next successful interval', () => {
    let progress = answer(strong(), date, false)
    progress = answer(progress, date, false)
    expect(progress.reviewSchedule).toMatchObject({ lapses: 2, intervalDays: 1, successStreak: 0 })
    expect(progress.nextReviewAt).toBe('2026-10-15')
    progress = answer(progress, '2026-10-15')
    expect(progress.reviewSchedule?.intervalDays).toBe(1)
    expect(progress.mistakes?.meaning?.errorCount).toBe(2)
  })
  it('does not resolve a mistake by same-day corrections, hints, repeated evidence or a different skill', () => {
    let progress = answer(strong(), date, false)
    progress = answer(progress, date)
    progress = answer(progress, '2026-10-15', true, true)
    progress = answer(progress, '2026-10-15', true, false, 'listen-word')
    progress = answer(progress, '2026-10-15', true, false, 'image-word', 2)
    expect(progress.mistakes?.meaning?.successfulReviewDays).toEqual([])
    progress = answer(progress, '2026-10-16')
    progress = answer(progress, '2026-10-16')
    expect(progress.mistakes?.meaning?.resolved).toBe(false)
    progress = answer(progress, '2026-10-17')
    expect(progress.mistakes?.meaning?.resolved).toBe(true)
    const data = createInitialData(); data.wordProgress['demo-cat'] = progress
    expect(mistakePool(data)).toEqual([])
    data.wordProgress['demo-cat'] = answer(progress, '2026-10-18', false)
    expect(mistakePool(data)).toHaveLength(1)
  })
  it('deduplicates evidence and keeps the pool across backup and browser reload without changing textbooks or balances', () => {
    const data = createInitialData()
    const id = 'dedupe'
    const evidence = { evidenceId: id, wordId: 'demo-cat', question: { id, type: 'image-word' as const }, date,
      correct: false, hintUsed: false, attemptNumber: 1, answeredAt: `${date}T12:00:00Z` }
    const progress = recordAnswer(strong(), evidence)
    expect(recordAnswer(progress, evidence)).toBe(progress)
    data.wordProgress['demo-cat'] = progress
    const restored = parseBackup(JSON.stringify({ backupVersion: 1, exportedAt: `${date}T12:00:00Z`, appData: data, media: [] })).appData
    expect(isAppData(restored)).toBe(true)
    expect(mistakePool(restored)).toEqual(mistakePool(data))
    expect(restored.words).toEqual(data.words); expect(restored.userProgress).toEqual(data.userProgress)
    expect(migrateStorage(data)).toBe(data)
    const invalid = structuredClone(data); invalid.wordProgress['demo-cat'].reviewSchedule!.intervalDays = 999
    expect(isAppData(invalid)).toBe(false)
  })
  it('exposes old recent errors and prioritizes persistent mistakes even after seven days', () => {
    const data = createInitialData()
    data.wordProgress['demo-cat'] = { ...strong(), recentErrors: [{ evidenceId: 'old', questionId: 'old', skill: 'meaning', date: '2026-10-01', attemptNumber: 1, hintUsed: false, answeredAt: '2026-10-01T12:00:00Z' }] }
    expect(mistakePool(data, 'demo-course')[0]).toMatchObject({ wordId: 'demo-cat', skill: 'meaning' })
    expect(dailyLearningTasks(data, date).mistakeWordIds).toEqual(['demo-cat'])
    expect(beginSession(data, date, { type: 'review' }).activeSession?.reviewWordIds).toContain('demo-cat')
  })
  it('regenerates due/weak tasks after progress changes, while resume always uses the saved session', () => {
    const data = createInitialData()
    data.wordProgress['demo-cat'] = answer(strong(), date, false)
    const tasks = dailyLearningTasks(data, '2026-10-15')
    expect(tasks.dueWordIds).toContain('demo-cat')
    expect(tasks.reviewWordIds).toContain('demo-cat')
    const started = beginSession(data, '2026-10-15', { type: 'review' })
    const resumed = dailyLearningTasks(started, '2026-10-16')
    expect(resumed.resumeSessionId).toBe(started.activeSession!.id)
    expect(resumed.reviewWordIds).toEqual(started.activeSession!.reviewWordIds)
    expect(resumed.remainingQuestions).toBe(started.activeSession!.questionPlan.length)
  })
})

describe('V1.5 lesson path and statistics', () => {
  it('uses all five ordered blocks, covers new-word meaning/sound, caps length and preserves restored plans', () => {
    const data = beginSession(createInitialData(), date)
    const plan = data.activeSession!.questionPlan
    expect([...new Set(plan.map(item => item.phase))]).toEqual([...LESSON_PHASES])
    expect(plan.length).toBeLessThanOrEqual(18)
    expect(new Set(plan.map(item => item.id)).size).toBe(plan.length)
    for (const id of data.activeSession!.newWordIds) {
      expect(plan.some(item => item.wordId === id && item.phase === 'understanding')).toBe(true)
      expect(plan.some(item => item.wordId === id && item.phase === 'listening')).toBe(true)
    }
    expect(beginSession(JSON.parse(JSON.stringify(data)), addLocalDays(date, 1)).activeSession!.questionPlan).toEqual(plan)
    expect(isAppData(data)).toBe(true)
    const mixed = createInitialData()
    mixed.units.push({ ...structuredClone(mixed.units[0]), id: 'school', theme: 'school', wordIds: ['pencil'], sentencePatternIds: [] })
    mixed.courses[0].unitIds.push('school')
    mixed.words.push({ ...mixed.words[0], id: 'pencil', english: 'pencil', chinese: '铅笔', unitId: 'school' })
    expect(buildQuestionPlan(mixed, 'demo-animals', ['demo-cat', 'pencil'], [], date).some(item => item.wordId === 'pencil')).toBe(false)
  })
  it('keeps missing-picture textbooks usable and queues a second failed answer for later reinforcement', () => {
    let data = beginSession(multiSessionFixture(), date)
    while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
    const first = data.activeSession!.questionPlan[0]
    const wrong = first.optionIds!.find(option => option !== first.correctAnswer)!
    data = submitQuestionAnswer(data, wrong, { date }).data
    expect(data.activeSession!.questionFeedback).toBe('retry')
    data = retryQuestion(data)
    data = submitQuestionAnswer(data, wrong, { date }).data
    expect(data.activeSession!.questionFeedback).toBe('reveal')
    expect(data.activeSession!.retryQueue?.[0].scheduledIndex).toBeGreaterThanOrEqual(3)
    expect(data.activeSession!.retryQueue?.[0].scheduledIndex).toBeLessThanOrEqual(5)
    expect(mistakePool(data).some(item => item.wordId === first.wordId)).toBe(true)
  })
  it('records active seconds across midnight, preserves legacy minutes, counts mastery and prevents double reward/time', () => {
    let data = beginSession(createInitialData(), date)
    const oldActive = structuredClone(data)
    delete oldActive.activeSession!.studySeconds; delete oldActive.activeSession!.studySecondsByDate
    const initialized = recordStudySeconds(oldActive, 0, date)
    expect(initialized.activeSession!.studySeconds).toBe(0)
    expect(initialized.activeSession!.questionPlan).toEqual(oldActive.activeSession!.questionPlan)
    expect(recordStudySeconds(data, 3600, date)).toBe(data)
    expect(recordStudySeconds(data, 30, 'invalid')).toBe(data)
    data = recordStudySeconds(data, 30, date)
    data = JSON.parse(JSON.stringify(data))
    data = recordStudySeconds(data, 15, '2026-10-15')
    expect(studyAnalytics(data, date).todayStudySeconds).toBe(30)
    while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
    while (data.activeSession!.stage !== 'reward') {
      const session = data.activeSession!
      data = submitQuestionAnswer(data, session.questionPlan[session.currentQuestionIndex].correctAnswer, { date }).data
      data = continueQuestion(data)
    }
    data = claimReward(data, '2026-10-15')
    expect(data.dailyStats[date].studySeconds).toBe(30)
    expect(data.dailyStats['2026-10-15'].studySeconds).toBe(15)
    expect(studyAnalytics(data, date)).toMatchObject({ completedSessions: 1, studySeconds: 45, learnedWords: 5 })
    expect(() => claimReward(data, '2026-10-15')).toThrow()
    expect(isAppData(data)).toBe(true)
    const legacy = createInitialData(); legacy.dailyStats[date] = { date, sessionsCompleted: 2, studyMinutes: 10, newWordsLearned: 5, reviewWordsCompleted: 0, questionsCompleted: 20 }
    expect(studyAnalytics(legacy, date).studySeconds).toBe(600)
  })
})
