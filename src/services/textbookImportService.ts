import type { AppData } from '../types/app'
import type { UnitTheme, WordType } from '../types/content'
import { addPattern, addWords, createUnit, editUnit, importCourse, parseCourseImport, type CourseImport } from './contentService'

export interface TextbookRow {
  course: string; unit: string; english: string; chinese: string
  theme?: string; phonetic?: string; example?: string; exampleChinese?: string; wordType?: string
  sentenceTemplate?: string; sentenceChinese?: string
}
export interface TextbookImportPreview { courses: CourseImport[]; issues: Array<{ row: number; message: string }>; wordCount: number }
export const TEXTBOOK_COLUMNS = ['course', 'unit', 'english', 'chinese', 'theme', 'phonetic', 'example', 'exampleChinese', 'wordType', 'sentenceTemplate', 'sentenceChinese'] as const
const aliases: Record<string, typeof TEXTBOOK_COLUMNS[number]> = { 课程: 'course', 单元: 'unit', 英文: 'english', 单词: 'english', 中文: 'chinese', 主题: 'theme', 音标: 'phonetic', 例句: 'example', 例句中文: 'exampleChinese', 类型: 'wordType', 句型: 'sentenceTemplate', 句型中文: 'sentenceChinese' }

/** Workbook adapters can call this directly: no spreadsheet vendor types leak into the learning model. */
export function previewTextbookRows(rows: TextbookRow[]): TextbookImportPreview {
  const courses: CourseImport[] = []
  const issues: TextbookImportPreview['issues'] = []
  if (!rows.length) issues.push({ row: 1, message: '没有可导入的教材行' })
  rows.forEach((source, index) => {
    const row = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, String(value ?? '').trim()])) as unknown as TextbookRow
    if (!row.course || !row.unit || !row.english || !row.chinese) { issues.push({ row: index + 2, message: '课程、单元、英文和中文必须填写' }); return }
    let course = courses.find(item => item.course.title === row.course)
    if (!course) { course = { course: { title: row.course }, units: [] }; courses.push(course) }
    let unit = course.units.find(item => item.title === row.unit)
    if (!unit) { unit = { title: row.unit, theme: (row.theme || 'custom') as UnitTheme, words: [], sentencePatterns: [] }; course.units.push(unit) }
    if (row.theme && row.theme !== unit.theme) { issues.push({ row: index + 2, message: '同一单元的主题必须一致' }); return }
    if (unit.words.some(word => word.english.toLowerCase() === row.english.toLowerCase())) { issues.push({ row: index + 2, message: `同一单元重复单词：${row.english}` }); return }
    const word = { english: row.english, chinese: row.chinese, phonetic: row.phonetic, example: row.example,
      exampleChinese: row.exampleChinese, wordType: (row.wordType || undefined) as WordType | undefined }
    try { parseCourseImport(JSON.stringify({ course: course.course, units: [{ ...unit, words: [word], sentencePatterns: [] }] })) }
    catch (error) { issues.push({ row: index + 2, message: error instanceof Error ? error.message : '单词格式错误' }); return }
    unit.words.push(word)
    if (row.sentenceTemplate) {
      const prior = unit.sentencePatterns.find(pattern => pattern.template === row.sentenceTemplate)
      if (prior && prior.chinese !== (row.sentenceChinese ?? '')) issues.push({ row: index + 2, message: '重复句型的中文不一致' })
      else if (!prior) unit.sentencePatterns.push({ template: row.sentenceTemplate, chinese: row.sentenceChinese ?? '', examples: [] })
    }
  })
  return { courses, issues, wordCount: courses.reduce((sum, course) => sum + course.units.reduce((n, unit) => n + unit.words.length, 0), 0) }
}

/** Excel clipboard TSV: quoted cells, embedded tabs/newlines and doubled quotes are supported. */
export function previewTextbookTable(raw: string): TextbookImportPreview {
  const matrix: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false
  const input = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  for (let index = 0; index < input.length; index++) {
    const char = input[index]
    if (char === '"' && (quoted || !cell)) { if (quoted && input[index + 1] === '"') { cell += '"'; index++ } else quoted = !quoted }
    else if (!quoted && (char === '\t' || char === '\n')) { row.push(cell); cell = ''; if (char === '\n') { matrix.push(row); row = [] } }
    else cell += char
  }
  if (quoted) throw new Error('表格中有未闭合的引号')
  row.push(cell); matrix.push(row)
  const header = (matrix.shift() ?? []).map(value => aliases[value.trim()] ?? TEXTBOOK_COLUMNS.find(key => key.toLowerCase() === value.trim().toLowerCase()))
  if (header.some(key => !key) || new Set(header).size !== header.length) throw new Error('表头包含未知或重复列，请使用提供的模板')
  if (!['course', 'unit', 'english', 'chinese'].every(key => header.includes(key as typeof TEXTBOOK_COLUMNS[number]))) throw new Error('表头必须包含课程、单元、英文、中文')
  const result = previewTextbookRows(matrix.filter(values => values.some(value => value.trim())).map(values => Object.fromEntries(header.map((key, index) => [key, values[index] ?? ''])) as unknown as TextbookRow))
  if (matrix.some(values => values.length > header.length)) result.issues.push({ row: 1, message: '部分行的列数超过表头，请检查制表符' })
  return result
}

export function applyTextbookImport(data: AppData, preview: TextbookImportPreview, courseId?: string): AppData {
  if (preview.issues.length || !preview.wordCount) throw new Error('请先修正导入错误，原教材尚未修改')
  // Revalidate at commit, even if a future workbook adapter bypasses the preview UI.
  const inputs = preview.courses.map(course => parseCourseImport(JSON.stringify(course)))
  if (!inputs.some(course => course.units.some(unit => unit.words.length))) throw new Error('没有可导入的单词')
  if (courseId) {
    const course = data.courses.find(item => item.id === courseId)
    if (!course || inputs.length !== 1) throw new Error('向现有教材添加单元时，请只导入一个课程')
    if (course.title.trim() !== inputs[0].course.title.trim()) throw new Error('表格课程名与所选教材不一致，请返回修改')
    if (inputs[0].units.some(unit => data.units.some(item => item.courseId === courseId && item.title.trim().toLowerCase() === unit.title.trim().toLowerCase()))) throw new Error('这个单元已存在，请在教材编辑中修改；导入不会覆盖旧单元')
    let next = data
    for (const unit of inputs[0].units) {
      next = createUnit(next, courseId, unit.title, unit.theme, unit.learningObjectives)
      const id = next.courses.find(item => item.id === courseId)!.unitIds.at(-1)!
      next = addWords(next, id, unit.words)
      for (const pattern of unit.sentencePatterns) next = addPattern(next, id, pattern)
      if (unit.words.length) next = editUnit(next, id, unit.title, unit.theme, 'ready')
    }
    return next
  }
  return inputs.reduce((next, course) => importCourse(next, course), data)
}
