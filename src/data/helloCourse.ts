import source from './helloTextbook.json'
import { parseCourseImport } from '../services/contentService'
import { TEXTBOOK_COLUMNS } from '../services/textbookImportService'

export const helloCourse = parseCourseImport(JSON.stringify(source))
export function helloTable(): string {
  const unit = helloCourse.units[0]
  const escape = (value: string) => /[\t\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  return [TEXTBOOK_COLUMNS.join('\t'), ...unit.words.map((word, index) => {
    const values: Record<string, string | undefined> = { course: helloCourse.course.title, unit: unit.title, theme: unit.theme,
      english: word.english, chinese: word.chinese, phonetic: word.phonetic, example: word.example, exampleChinese: word.exampleChinese, wordType: word.wordType,
      sentenceTemplate: unit.sentencePatterns[index]?.template, sentenceChinese: unit.sentencePatterns[index]?.chinese }
    return TEXTBOOK_COLUMNS.map(key => escape(values[key] ?? '')).join('\t')
  })].join('\n')
}
