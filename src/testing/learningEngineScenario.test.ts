import { describe, expect, it } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { isAppData } from '../utils/validation'
import { reviewCandidates } from '../services/learningEngine/reviewScheduler'
import { runLearningEngineScenario } from './learningEngineScenario'

describe('rabbit/cat/dog multi-day engine acceptance', () => {
  it('shows every rabbit checkpoint, without granting mastery just for three dates', () => {
    const { steps } = runLearningEngineScenario()
    const rabbit = steps.filter(step => step.word === 'rabbit')
    expect(rabbit.map(step => [step.meaning, step.listening, step.spelling, step.sentence, step.overallMastery, step.stage, step.nextReviewAt])).toEqual([
      [0, 0, 0, 0, 0, 'introduced', '2026-10-08'],
      [0.45, 0, 0, 0, 0.135, 'recognizing', '2026-10-08'],
      [0.45, 0, 0, 0, 0.135, 'recognizing', '2026-10-08'],
      [0.45, 0, 0, 0, 0.135, 'recognizing', '2026-10-08'],
      [0.45, 0.65, 0, 0, 0.33, 'recognizing', '2026-10-08'],
      [0.9, 1.3, 0.65, 0.65, 0.92, 'recognizing', '2026-10-09'],
      [1.5, 1.95, 1.3, 1.35, 1.565, 'recognizing', '2026-10-11'],
      // V1.5 advances spacing only on due, independent review; early practice keeps the due date.
      [2.1, 2.6, 1.95, 2.05, 2.21, 'recognizing', '2026-10-12'],
      [2.7, 3.25, 2.6, 2.75, 2.855, 'recalling', '2026-10-14'],
      [3.3, 3.9, 3.25, 3.45, 3.5, 'recalling', '2026-10-18'],
      [3.9, 4.55, 3.9, 4.15, 4.145, 'mastered', '2026-10-23'],
      [4.5, 5, 4.55, 4.85, 4.73, 'mastered', '2026-11-04'],
    ])
    expect(rabbit[4].successfulDays).toEqual([])
    expect(rabbit[7].successfulDays).toHaveLength(3)
    expect(rabbit[7].stage).not.toBe('mastered')
    expect(rabbit[10].successfulDays).toHaveLength(6)
  })

  it('keeps meaning-strong cat and listening-strong dog distinct, with targeted weak skills', () => {
    const { progress } = runLearningEngineScenario()
    expect([progress.cat.meaning, progress.cat.listening, progress.cat.spelling, progress.cat.sentence]).toEqual([4.5, 0.45, 0.65, 0])
    expect([progress.dog.meaning, progress.dog.listening, progress.dog.spelling, progress.dog.sentence]).toEqual([1.35, 4.5, 0.55, 2])
    const data = createInitialData()
    for (const word of ['rabbit', 'cat', 'dog']) data.wordProgress[`demo-${word}`] = { ...progress[word], wordId: `demo-${word}` }
    expect(isAppData(data)).toBe(true)
    expect(progress.cat.nextReviewAt).toBe('2026-10-11')
    expect(progress.dog.nextReviewAt).toBe('2026-10-11')
    const candidates = reviewCandidates(data, '2026-10-10', 'demo-course', 'same-day')
    expect(candidates.find(item => item.wordId === 'demo-cat')?.weakSkills).toContain('listening')
    expect(candidates.find(item => item.wordId === 'demo-dog')?.weakSkills).toContain('spelling')
  })
})
