import { submitHeardAnswer as submitQuestionAnswer } from '../testing/heardAudioFixture'
import { describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { helloCourse, helloTable } from '../data/helloCourse'
import { applyTextbookImport, previewTextbookTable } from './textbookImportService'
import { importCourse } from './contentService'
import { textbookPreviewSummary, textbookQuality } from './textbookQualityService'
import { beginSession, advanceLearn, claimReward, continueQuestion, retryQuestion } from './sessionService'
import { recordStudySeconds } from './learningEngine/studyAnalytics'
import { familyTestReport, familyTestWeek, saveFamilyFeedback } from './familyTestService'
import { isAppData } from '../utils/validation'
import { parseBackup } from './backupService'
import type { AppData } from '../types/app'
import { isSimplePrimarySentence } from '../utils/simpleSentence'

const date = '2026-10-14'
function finish(input: AppData, day = date, wrong = false) {
  let data = input
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data, day)
  if (wrong) {
    const q = data.activeSession!.questionPlan[0]
    const incorrect = q.optionIds!.find(option => option !== q.correctAnswer)!
    data = submitQuestionAnswer(data, incorrect, { date: day }).data
    data = retryQuestion(data)
  }
  while (data.activeSession!.stage !== 'reward') {
    const session = data.activeSession!
    data = submitQuestionAnswer(data, session.questionPlan[session.currentQuestionIndex].correctAnswer, { date: day }).data
    data = continueQuestion(data)
  }
  return claimReward(data, day)
}

describe('V1.6 textbook onboarding', () => {
  it('previews the ten-word Hello unit with three sentence patterns and image/example quality counts', () => {
    const preview = previewTextbookTable(helloTable())
    expect(preview.issues).toEqual([])
    expect(preview.wordCount).toBe(10)
    const summary = textbookPreviewSummary(preview)[0].units[0]
    expect(summary).toMatchObject({ wordCount: 10, patternCount: 3, missingImages: 10 })
    expect(summary.missingExamples).toEqual([])
    expect(summary.complexExamples).toEqual([])
    const data = applyTextbookImport(createInitialData(), preview)
    expect(data.courses).toHaveLength(2)
    expect(data.words).toHaveLength(15)
    expect(textbookQuality(data, data.units.at(-1)!.id).filter(item => item.kind === 'image')).toHaveLength(10)
    expect(isAppData(data)).toBe(true)
  })
  it('supports another unit in the same textbook without replacing old progress; rejects title/duplicate-unit conflicts', () => {
    const data = applyTextbookImport(createInitialData(), previewTextbookTable(helloTable()))
    const course = data.courses.at(-1)!
    const row = `course\tunit\tenglish\tchinese\n${course.title}\tUnit 2 School\tpencil\t铅笔`
    const original = structuredClone(data)
    const next = applyTextbookImport(data, previewTextbookTable(row), course.id)
    expect(next.courses).toHaveLength(data.courses.length)
    expect(next.courses.at(-1)!.unitIds).toHaveLength(2)
    expect(next.wordProgress).toEqual(data.wordProgress)
    expect(data).toEqual(original)
    expect(() => applyTextbookImport(data, previewTextbookTable(helloTable()), course.id)).toThrow('已存在')
    expect(() => applyTextbookImport(data, previewTextbookTable(row.replace(course.title, '另一个教材')), course.id)).toThrow('不一致')
  })
  it('allows errors to be corrected and offers a simple sentence when the row has no example', () => {
    const invalid = 'course\tunit\tenglish\tchinese\n教材\tUnit 1\tbook\t'
    expect(previewTextbookTable(invalid).issues.length).toBeGreaterThan(0)
    const corrected = previewTextbookTable(invalid + '书')
    expect(corrected.issues).toEqual([])
    expect(textbookPreviewSummary(corrected)[0].units[0].missingExamples[0].suggestion).toBe('This is my book.')
    expect(isSimplePrimarySentence('I like cats because cats jump.')).toBe(false)
    expect(isSimplePrimarySentence('This is a cat.')).toBe(true)
  })
  it('ships original Hello examples and patterns as valid import data', () => {
    expect(helloCourse.units[0].words).toHaveLength(10)
    expect(helloCourse.units[0].sentencePatterns).toHaveLength(3)
    expect(helloCourse.units[0].words.every(word => word.example && word.exampleChinese)).toBe(true)
  })
})

describe('V1.6 real learning sessions and family reports', () => {
  it('splits a light lesson into 2/2/1 new words without skipping the remaining words or duplicate first-clear rewards', () => {
    let data = createInitialData(); data.settings.studyTargetMinutes = 5
    const counts: number[] = []
    for (let index = 0; index < 3; index++) {
      data = beginSession(data, date, { type: 'lesson' })
      const session = data.activeSession!
      expect(session.targetMinutes).toBe(5)
      expect(session.questionPlan.length).toBeLessThanOrEqual(10)
      expect(session.firstTimeLessonCompletion).toBe(index === 2)
      counts.push(session.newWordIds.length)
      data = finish(data)
      if (index < 2) expect(data.userProgress.completedLessonIds).toEqual([])
    }
    expect(counts).toEqual([2, 2, 1])
    expect(data.userProgress.completedLessonIds).toEqual(['demo-animals:lesson:1'])
    expect(data.rewardLedger.lessonIds).toEqual(['demo-animals:lesson:1'])
    expect(isAppData(data)).toBe(true)
  })
  it('uses normal/challenge question budgets and preserves an existing session when settings or dates change', () => {
    const normal = beginSession(createInitialData(), date, { minutes: 10 })
    const challenge = beginSession(createInitialData(), date, { minutes: 15 })
    expect(normal.activeSession!.questionPlan.length).toBeLessThanOrEqual(18)
    expect(challenge.activeSession!.questionPlan.length).toBeGreaterThan(normal.activeSession!.questionPlan.length)
    expect(challenge.activeSession!.questionPlan.length).toBeLessThanOrEqual(22)
    expect(beginSession(challenge, '2026-10-15', { minutes: 5 })).toBe(challenge)
  })
  it('permits ten same-day sessions and keeps reward limits separate from access to learning', () => {
    let data = finish(beginSession(createInitialData(), date))
    for (let index = 0; index < 9; index++) {
      data = beginSession(data, date, { type: 'practice', unitId: 'demo-animals', minutes: 5 })
      expect(data.activeSession).toBeDefined()
      data = finish(data)
    }
    expect(data.sessionHistory).toHaveLength(10)
    expect(data.dailyStats[date].sessionsCompleted).toBe(10)
    expect(data.userProgress.coins).toBeLessThanOrEqual(35)
    expect(isAppData(data)).toBe(true)
  })
  it('runs seven simulated Hello learning days with repeat sessions, exact seconds and no damage to the original textbook', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      let data = importCourse(createInitialData(), helloCourse)
      const originals = structuredClone(data.words.slice(0, 5))
      for (let day = 14; day <= 20; day++) {
        const date = `2026-10-${day}`
        vi.setSystemTime(new Date(`${date}T12:00:00`))
        const lesson = beginSession(data, date, { type: 'lesson', minutes: 5 })
        data = lesson.activeSession ? lesson : beginSession(data, date, { type: 'practice', unitId: data.units.at(-1)!.id, minutes: 5 })
        for (let index = 0; index < 10; index++) data = recordStudySeconds(data, 30, date)
        data = finish(data, date, day === 14)
        data = beginSession(data, date, { type: 'practice', unitId: data.units.at(-1)!.id, minutes: 5 })
        for (let index = 0; index < 10; index++) data = recordStudySeconds(data, 30, date)
        data = finish(data, date)
        expect(familyTestReport(data, date).studySeconds).toBe(600)
        expect(isAppData(JSON.parse(JSON.stringify(data)))).toBe(true)
      }
      expect(data.words.slice(0, 5)).toEqual(originals)
      expect(familyTestWeek(data, '2026-10-20').filter(day => day.sessionCount)).toHaveLength(7)
      expect(data.sessionHistory).toHaveLength(14)
      const first = familyTestReport(data, '2026-10-14')
      expect(first.wrongWords[0].errors).toBe(1)
      expect(first.difficulties.some(item => item.errors > 0)).toBe(true)
    } finally { vi.useRealTimers() }
  })
  it('saves one feedback entry per day and includes it in backups without inventing absent-day data', () => {
    let data = saveFamilyFeedback(createInitialData(), { date, engagement: 'keen', difficulty: 'hard', notes: '拼写需要帮助' })
    data = saveFamilyFeedback(data, { date, engagement: 'okay', difficulty: 'just-right', notes: '下午愿意学' })
    expect(data.familyFeedback).toHaveLength(1)
    const restored = parseBackup(JSON.stringify({ backupVersion: 1, exportedAt: new Date().toISOString(), appData: data, media: [] })).appData
    expect(familyTestReport(restored, date).feedback?.notes).toBe('下午愿意学')
    expect(familyTestWeek(restored, date).every(day => day.sessionCount === 0)).toBe(true)
    expect(() => saveFamilyFeedback(data, { date: 'bad', engagement: 'keen', difficulty: 'hard', notes: '' })).toThrow()
    expect(isAppData(restored)).toBe(true)
  })
})
