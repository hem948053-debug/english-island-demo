import { describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { applyTextbookImport, previewTextbookRows, previewTextbookTable } from './textbookImportService'
import { isAppData } from '../utils/validation'
import { mediaLibrary, removeUnusedMedia } from './mediaLibraryService'

describe('real textbook import and picture management', () => {
  it('groups courses/units, preserves manual sentences and applies only after preview without rewriting old data', () => {
    const preview = previewTextbookTable('课程\t单元\t英文\t中文\t主题\t例句\t例句中文\t句型\t句型中文\n三年级上册\tUnit 1\tbook\t书\tschool\tI have a book.\t我有一本书。\tThis is my {word}.\t这是我的{meaning}。\n三年级上册\tUnit 2\tred\t红色\tcolors\t\t\t\t\n四年级上册\tUnit 1\tapple\t苹果\tfood\t\t\t\t')
    expect(preview.issues).toEqual([]); expect(preview.courses).toHaveLength(2)
    const old = createInitialData(); const before = structuredClone(old)
    const data = applyTextbookImport(old, preview)
    expect(old).toEqual(before); expect(data.words.slice(0, 5)).toEqual(old.words)
    expect(data.words.find(word => word.english === 'book')).toMatchObject({ example: 'I have a book.', exampleChinese: '我有一本书。', exampleSource: 'manual' })
    expect(data.units.slice(1)).toHaveLength(3); expect(data.sentencePatterns.at(-1)?.template).toBe('This is my {word}.')
    expect(data.wordProgress).toEqual(old.wordProgress); expect(data.rewardLedger).toEqual(old.rewardLedger)
    expect(isAppData(data)).toBe(true)
  })
  it('rejects duplicates, incomplete rows and invalid types atomically', () => {
    const row = { course: '教材', unit: 'Unit 1', english: 'cat', chinese: '猫' }
    for (const rows of [[row, { ...row, english: 'CAT' }], [{ ...row, chinese: '' }], [{ ...row, wordType: 'bad' }]]) {
      const preview = previewTextbookRows(rows)
      expect(preview.issues.length).toBeGreaterThan(0)
      expect(() => applyTextbookImport(createInitialData(), preview)).toThrow()
    }
  })
  it('parses Excel quoted cells and reports malformed headers/quotes/extra cells', () => {
    const preview = previewTextbookTable('course\tunit\tenglish\tchinese\texample\n教材\tUnit 1\tcat\t猫\t"This is a cat.\nI like cats."')
    expect(preview.courses[0].units[0].words[0].example).toContain('\n')
    expect(() => previewTextbookTable('english\tchinese\ncat\t猫')).toThrow()
    expect(() => previewTextbookTable('course\tunit\tenglish\tchinese\n"unclosed')).toThrow()
    expect(previewTextbookTable('course\tunit\tenglish\tchinese\na\tu\tcat\t猫\textra').issues.length).toBeGreaterThan(0)
    expect(previewTextbookRows([]).issues.length).toBeGreaterThan(0)
  })
  it('lists reuse references and allows deleting only unused media, including references in another course', async () => {
    const data = createInitialData(); data.words[0].imageMediaId = 'used'
    const remove = vi.fn().mockResolvedValue(undefined)
    const result = await mediaLibrary(data, async () => ['used', 'unused'], async () => new Blob(['image'], { type: 'image/png' }))
    expect(result[0].wordIds).toEqual(['demo-cat']); expect(result[1].wordIds).toEqual([])
    await expect(removeUnusedMedia(data, 'used', remove)).rejects.toThrow()
    expect(remove).not.toHaveBeenCalled()
    await removeUnusedMedia(data, 'unused', remove); expect(remove).toHaveBeenCalledWith('unused')
  })
})
