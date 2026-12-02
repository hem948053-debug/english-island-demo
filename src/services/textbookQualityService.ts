import type { AppData } from '../types/app'
import { hasVisual } from './visualService'
import { resolveSentence } from './learningEngine/sentenceEngine'
import { isSimplePrimarySentence } from '../utils/simpleSentence'
import type { TextbookImportPreview } from './textbookImportService'
import { generateSentence } from './sentenceGeneratorService'

export function textbookQuality(data: AppData, unitId: string) {
  const words = data.words.filter(word => word.unitId === unitId)
  return words.flatMap(word => {
    const issues: Array<{ wordId: string; english: string; kind: 'image' | 'example' | 'grammar'; message: string }> = []
    if (!hasVisual(word)) issues.push({ wordId: word.id, english: word.english, kind: 'image', message: '缺少图片；建议添加清晰配图，提高记忆效果。' })
    const resolved = resolveSentence(data, word)
    if (!word.example?.trim()) issues.push({ wordId: word.id, english: word.english, kind: 'example', message: `未录入例句；系统建议：${resolved.english}` })
    if (!isSimplePrimarySentence(resolved.english)) issues.push({ wordId: word.id, english: word.english, kind: 'grammar', message: '例句可能过长或包含复杂句式，请家长核对；不会用于句子练习。' })
    return issues
  })
}

export function textbookPreviewSummary(preview: TextbookImportPreview) {
  return preview.courses.map(course => ({ title: course.course.title, units: course.units.map(unit => ({
    title: unit.title, wordCount: unit.words.length, patternCount: unit.sentencePatterns.length,
    missingImages: unit.words.filter(word => !word.imageMediaId).length,
    missingExamples: unit.words.filter(word => !word.example?.trim()).map((word, index) => ({ english: word.english,
      suggestion: generateSentence({ ...word, id: `preview:${index}`, unitId: 'preview', order: index, createdAt: '', updatedAt: '' }, unit.theme) })),
    complexExamples: unit.words.filter(word => word.example?.trim() && !isSimplePrimarySentence(word.example)).map(word => word.english),
  })) }))
}
