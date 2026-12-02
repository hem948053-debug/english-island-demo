import { describe, expect, it } from 'vitest'
import { createWordSkillProgress } from './learningEngine/masteryEngine'
import { createInitialData } from '../data/demoCourse'
import { isAppData } from '../utils/validation'
import { buildLessonOutlines } from './lessonService'
import {
  activateCourse, addPattern, addWords, createCourse, createUnit, deleteCourse, deleteUnit,
  deleteWord, editWord, editPattern, editUnit, importCourse, moveWord, parseBulkWords, parseCourseImport,
} from './contentService'

describe('content management', () => {
  it('saves generated examples and preserves an adult override', () => {
    let data = addWords(createInitialData(), 'demo-animals', [{ english: 'apple', chinese: '苹果', wordType: 'food' }])
    const apple = data.words.at(-1)!
    expect(apple.example).toBe('I like apples.')
    expect(apple.exampleChinese).toBe('我喜欢苹果。')
    expect(apple.exampleSource).toBe('auto')
    data = editWord(data, apple.id, { english: 'apple', chinese: '苹果', wordType: 'food', example: 'This is an apple.', exampleChinese: '这是一个苹果。' })
    expect(data.words.at(-1)?.example).toBe('This is an apple.')
    expect(data.words.at(-1)?.exampleSource).toBe('manual')
  })
  it('creates a replaceable course and splits ordered words into 5 and 1', () => {
    let data = createCourse(createInitialData(), '三年级英语上册')
    const courseId = data.userProgress.activeCourseId!
    data = createUnit(data, courseId, 'Unit 1 Animals', 'animals')
    const unitId = data.userProgress.activeUnitId!
    data = addWords(data, unitId, ['cat', 'dog', 'bird', 'fish', 'rabbit', 'panda'].map(english => ({ english, chinese: english })))
    const unit = data.units.find(item => item.id === unitId)!
    expect(buildLessonOutlines(unit).map(item => item.wordIds.length)).toEqual([5, 1])
    const firstId = unit.wordIds[0]
    data = moveWord(data, firstId, 5)
    expect(data.units.find(item => item.id === unitId)!.wordIds.at(-1)).toBe(firstId)
    expect(data.words.find(item => item.id === firstId)!.id).toBe(firstId)
    expect(isAppData(data)).toBe(true)
  })

  it('parses bulk text and previews validated JSON before import', () => {
    expect(parseBulkWords('cat | 猫 | /kæt/ | This is a cat.\ndog\t狗')).toHaveLength(2)
    expect(() => parseBulkWords('cat')).toThrow('第 1 行')
    expect(() => parseCourseImport('{"course":{"title":"test"},"units":[{"title":"U","theme":"animals","words":[{"english":"cat"}],"sentencePatterns":[]}]}')).toThrow()
    const input = parseCourseImport(JSON.stringify({
      course: { title: '正式教材' },
      units: [{ title: 'Unit 1', theme: 'animals', words: [{ english: 'cat', chinese: '猫' }], sentencePatterns: [{ template: 'This is ___.', examples: ['This is a cat.'] }] }],
    }))
    const data = importCourse(createInitialData(), input)
    expect(data.courses).toHaveLength(2)
    expect(data.units.find(item => item.courseId === data.userProgress.activeCourseId)?.status).toBe('ready')
    expect(isAppData(data)).toBe(true)
  })

  it('removes dependent records and does not leave invalid references', () => {
    let data = createInitialData()
    const unitId = data.units[0].id
    data = addPattern(data, unitId, { template: 'I like ___.' })
    const wordId = data.units[0].wordIds[0]
    data.wordProgress[wordId] = { ...createWordSkillProgress(wordId), mastery: 1, correctCount: 1 }
    data = deleteWord(data, wordId)
    expect(data.wordProgress[wordId]).toBeUndefined()
    data = deleteUnit(data, unitId)
    expect(data.words).toHaveLength(0)
    expect(data.sentencePatterns).toHaveLength(0)
    expect(isAppData(data)).toBe(true)
    data = deleteCourse(data, 'demo-course')
    expect(data.courses).toHaveLength(0)
    expect(isAppData(data)).toBe(true)
    expect(() => activateCourse(data, 'missing')).toThrow()
  })

  it('imports objectives and compatible sentence types/difficulty and preserves them during ordinary edits', () => {
    const input = parseCourseImport(JSON.stringify({ course: { title: '小学英语' }, units: [{
      title: 'Animals', theme: 'animals', learningObjectives: ['听懂动物词', '理解简单句'],
      words: [{ english: 'cat', chinese: '猫' }], sentencePatterns: [{ template: 'This is a ___.', compatibleWordTypes: ['animal'], difficulty: 2 }],
    }] }))
    let data = importCourse(createInitialData(), input)
    const unit = data.units.at(-1)!
    const pattern = data.sentencePatterns.at(-1)!
    data = editUnit(data, unit.id, 'Unit 1 Animals', 'animals', 'ready')
    data = editPattern(data, pattern.id, { template: 'I like ___.' })
    expect(data.units.at(-1)!.learningObjectives).toEqual(['听懂动物词', '理解简单句'])
    expect(data.sentencePatterns.at(-1)).toMatchObject({ compatibleWordTypes: ['animal'], difficulty: 2 })
    expect(isAppData(data)).toBe(true)
    for (const invalid of [{ difficulty: 6 }, { compatibleWordTypes: ['invalid'] }]) {
      expect(() => parseCourseImport(JSON.stringify({ ...input, units: [{ ...input.units[0], sentencePatterns: [{ template: 'I like ___.', ...invalid }] }] }))).toThrow()
    }
  })
})
