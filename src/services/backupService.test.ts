import { describe, expect, it } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { emptyAppData, parseBackup, resetLearningProgress } from './backupService'
import { isAppData } from '../utils/validation'
import { createWordSkillProgress } from './learningEngine/masteryEngine'

describe('backup validation and reset', () => {
  it('shows backup contents only after schema validation', () => {
    const raw = JSON.stringify({ backupVersion: 1, exportedAt: '2026-10-05T00:00:00Z', appData: createInitialData(), media: [] })
    expect(parseBackup(raw).appData.words).toHaveLength(5)
    expect(() => parseBackup('{"backupVersion":1,"appData":{}}')).toThrow()
    const missingImage = createInitialData()
    missingImage.words[0].imageMediaId = 'missing-file'
    expect(() => parseBackup(JSON.stringify({ backupVersion: 1, exportedAt: '2026-10-05', appData: missingImage, media: [] }))).toThrow('图片或音频')
  })

  it('preserves textbook content when resetting learning progress', () => {
    const data = createInitialData()
    data.userProgress.coins = 50
    data.wordProgress['demo-cat'] = { ...createWordSkillProgress('demo-cat'), mastery: 2, correctCount: 2 }
    const reset = resetLearningProgress(data)
    expect(reset.words).toHaveLength(5)
    expect(reset.userProgress.coins).toBe(0)
    expect(reset.wordProgress).toEqual({})
    expect(isAppData(reset)).toBe(true)
    expect(emptyAppData().courses).toHaveLength(0)
    expect(isAppData(emptyAppData())).toBe(true)
  })
})
