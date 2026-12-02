import { validLearningPolicy } from './learningEngine/learningPolicy'
import type { AppData } from '../types/app'
import { createId } from '../utils/id'
import type { Course, SentencePattern, Unit, UnitTheme, Word, WordType, TextbookUnit } from '../types/content'
import { checkTextbookUnit, validSourceId, validTextbookWord } from '../utils/textbookValidation'
import { resolveSentence } from './learningEngine/sentenceEngine'

type WordInput = Pick<Word, 'english' | 'chinese'> & Partial<Pick<Word, 'id' | 'learningPolicy' | 'textbook' | 'phonetic' | 'example' | 'exampleChinese' | 'imageMediaId' | 'audioMediaId' | 'category' | 'wordType'>>
type PatternInput = Pick<SentencePattern, 'template'> & Partial<Pick<SentencePattern, 'chinese' | 'examples' | 'compatibleWordTypes' | 'difficulty'>>
export interface CourseImport {
  course: { id?: string; title: string; description?: string }
  units: Array<{ id?: string; title: string; theme: UnitTheme; textbook?: TextbookUnit; learningObjectives?: string[]; words: WordInput[]; sentencePatterns: PatternInput[] }>
}

const now = () => new Date().toISOString()
const id = createId
const clean = (value: string) => value.trim()
const requireText = (value: string, label: string) => {
  const result = clean(value)
  if (!result) throw new Error(`请填写${label}`)
  return result
}
const clone = (data: AppData): AppData => structuredClone(data)
const required = <T>(value: T | undefined, label: string): T => {
  if (!value) throw new Error(`${label}不存在`)
  return value
}
function invalidateUnitLessons(data: AppData, unitId: string) {
  data.userProgress.completedLessonIds = data.userProgress.completedLessonIds.filter(item => !item.startsWith(`${unitId}:lesson:`))
  data.userProgress.completedUnitIds = data.userProgress.completedUnitIds.filter(item => item !== unitId)
}

export function createCourse(data: AppData, title: string, description = '', sourceId?: string): AppData {
  const next = clone(data)
  const stamp = now()
  const course: Course = { id: sourceId ?? id(), title: requireText(title, '课程名称'), description: clean(description), unitIds: [], active: true, createdAt: stamp, updatedAt: stamp }
  next.courses.forEach(item => { item.active = false })
  next.courses.push(course)
  next.userProgress.activeCourseId = course.id
  delete next.userProgress.activeUnitId
  return next
}

export function editCourse(data: AppData, courseId: string, title: string, description: string): AppData {
  const next = clone(data)
  const course = required(next.courses.find(item => item.id === courseId), '课程')
  course.title = requireText(title, '课程名称')
  course.description = clean(description)
  course.updatedAt = now()
  return next
}

export function activateCourse(data: AppData, courseId: string): AppData {
  const next = clone(data)
  const course = required(next.courses.find(item => item.id === courseId), '课程')
  next.courses.forEach(item => { item.active = item.id === course.id })
  next.userProgress.activeCourseId = course.id
  next.userProgress.activeUnitId = course.unitIds[0]
  return next
}

export function deleteCourse(data: AppData, courseId: string): AppData {
  const next = clone(data)
  const course = required(next.courses.find(item => item.id === courseId), '课程')
  const unitIds = new Set(course.unitIds)
  const wordIds = new Set(next.words.filter(word => unitIds.has(word.unitId)).map(word => word.id))
  next.courses = next.courses.filter(item => item.id !== courseId)
  next.units = next.units.filter(item => !unitIds.has(item.id))
  next.words = next.words.filter(item => !wordIds.has(item.id))
  next.sentencePatterns = next.sentencePatterns.filter(item => !unitIds.has(item.unitId))
  wordIds.forEach(wordId => { delete next.wordProgress[wordId] })
  next.userProgress.completedUnitIds = next.userProgress.completedUnitIds.filter(item => !unitIds.has(item))
  next.userProgress.completedLessonIds = next.userProgress.completedLessonIds.filter(item => ![...unitIds].some(id => item.startsWith(`${id}:lesson:`)))
  if (next.activeSession?.courseId === courseId) delete next.activeSession
  if (next.userProgress.activeCourseId === courseId) {
    const fallback = next.courses[0]
    next.courses.forEach(item => { item.active = item.id === fallback?.id })
    next.userProgress.activeCourseId = fallback?.id
    next.userProgress.activeUnitId = fallback?.unitIds[0]
  }
  return next
}

export function createUnit(data: AppData, courseId: string, title: string, theme: UnitTheme, learningObjectives: string[] = [], sourceId?: string): AppData {
  const next = clone(data)
  const course = required(next.courses.find(item => item.id === courseId), '课程')
  const unit: Unit = { id: sourceId ?? id(), courseId, title: requireText(title, '单元名称'), order: course.unitIds.length, theme, wordIds: [], sentencePatternIds: [], status: 'draft', learningObjectives: learningObjectives.map(clean).filter(Boolean) }
  next.units.push(unit)
  course.unitIds.push(unit.id)
  course.updatedAt = now()
  if (next.userProgress.activeCourseId === courseId && !next.userProgress.activeUnitId) next.userProgress.activeUnitId = unit.id
  return next
}

export function editUnit(data: AppData, unitId: string, title: string, theme: UnitTheme, status: Unit['status'], learningObjectives?: string[]): AppData {
  const next = clone(data)
  const unit = required(next.units.find(item => item.id === unitId), '单元')
  if (status === 'ready' && unit.wordIds.length === 0) throw new Error('请先添加单词，再将单元设为可学习')
  unit.title = requireText(title, '单元名称')
  unit.theme = theme
  unit.status = status
  if (learningObjectives) unit.learningObjectives = learningObjectives.map(clean).filter(Boolean)
  return next
}

export function deleteUnit(data: AppData, unitId: string): AppData {
  const next = clone(data)
  const unit = required(next.units.find(item => item.id === unitId), '单元')
  const course = required(next.courses.find(item => item.id === unit.courseId), '课程')
  course.unitIds = course.unitIds.filter(item => item !== unitId)
  next.units = next.units.filter(item => item.id !== unitId)
  next.words = next.words.filter(item => item.unitId !== unitId)
  next.sentencePatterns = next.sentencePatterns.filter(item => item.unitId !== unitId)
  unit.wordIds.forEach(wordId => { delete next.wordProgress[wordId] })
  next.userProgress.completedUnitIds = next.userProgress.completedUnitIds.filter(item => item !== unitId)
  next.userProgress.completedLessonIds = next.userProgress.completedLessonIds.filter(item => !item.startsWith(`${unitId}:lesson:`))
  if (next.userProgress.activeUnitId === unitId) next.userProgress.activeUnitId = course.unitIds[0]
  if (next.activeSession?.unitId === unitId) delete next.activeSession
  reorderUnits(next, course)
  return next
}

function reorderUnits(data: AppData, course: Course) {
  course.unitIds.forEach((unitId, order) => { required(data.units.find(unit => unit.id === unitId), '单元').order = order })
  course.updatedAt = now()
}

export function moveUnit(data: AppData, unitId: string, toIndex: number): AppData {
  const next = clone(data)
  const unit = required(next.units.find(item => item.id === unitId), '单元')
  const course = required(next.courses.find(item => item.id === unit.courseId), '课程')
  const from = course.unitIds.indexOf(unitId)
  if (toIndex < 0 || toIndex >= course.unitIds.length || from < 0) return next
  course.unitIds.splice(from, 1)
  course.unitIds.splice(toIndex, 0, unitId)
  reorderUnits(next, course)
  return next
}

export function addWords(data: AppData, unitId: string, inputs: WordInput[]): AppData {
  const next = clone(data)
  const unit = required(next.units.find(item => item.id === unitId), '单元')
  for (const input of inputs) {
    if (input.id && next.words.some(word => word.id === input.id)) throw new Error(`词条 ID 已存在：${input.id}`)
    if (next.words.some(word => word.unitId === unitId && word.english.toLowerCase() === clean(input.english).toLowerCase())) throw new Error(`单元内已存在单词：${clean(input.english)}`)
    const stamp = now()
    const word: Word = {
      id: input.id ?? id(), learningPolicy: input.learningPolicy, textbook: input.textbook, unitId, order: unit.wordIds.length,
      english: requireText(input.english, '英文'), chinese: requireText(input.chinese, '中文'),
      phonetic: clean(input.phonetic ?? ''), example: clean(input.example ?? ''),
      exampleChinese: clean(input.exampleChinese ?? ''), exampleSource: input.example?.trim() ? 'manual' : 'auto', imageMediaId: input.imageMediaId,
      audioMediaId: input.audioMediaId, category: input.category, wordType: input.wordType,
      createdAt: stamp, updatedAt: stamp,
    }
    if (word.exampleSource === 'auto') { const sentence = resolveSentence(next, word); word.example = sentence.english; word.exampleChinese = sentence.chinese }
    next.words.push(word)
    unit.wordIds.push(word.id)
  }
  if (inputs.length > 0) invalidateUnitLessons(next, unitId)
  return next
}

export function editWord(data: AppData, wordId: string, input: WordInput): AppData {
  const next = clone(data)
  const word = required(next.words.find(item => item.id === wordId), '单词')
  if (next.words.some(other => other.unitId === word.unitId && other.id !== wordId && other.english.toLowerCase() === clean(input.english).toLowerCase())) throw new Error('同一单元不能重复录入相同英文单词')
  word.english = requireText(input.english, '英文')
  word.chinese = requireText(input.chinese, '中文')
  word.phonetic = clean(input.phonetic ?? '')
  word.example = clean(input.example ?? '')
  word.exampleChinese = clean(input.exampleChinese ?? '')
  word.exampleSource = word.example ? 'manual' : 'auto'
  word.imageMediaId = input.imageMediaId
  word.audioMediaId = input.audioMediaId
  word.category = input.category
  word.wordType = input.wordType
  if (word.exampleSource === 'auto') {
    const sentence = resolveSentence(next, word)
    word.example = sentence.english
    word.exampleChinese = sentence.chinese
  }
  word.updatedAt = now()
  if (data.words.find(item => item.id === wordId)?.english !== word.english) {
    delete next.wordProgress[wordId]
    invalidateUnitLessons(next, word.unitId)
    if (next.activeSession?.questionPlan.some(item => item.wordId === wordId || item.optionIds?.includes(wordId))) delete next.activeSession
  }
  return next
}

export function deleteWord(data: AppData, wordId: string): AppData {
  const next = clone(data)
  const word = required(next.words.find(item => item.id === wordId), '单词')
  const unit = required(next.units.find(item => item.id === word.unitId), '单元')
  unit.wordIds = unit.wordIds.filter(item => item !== wordId)
  if (unit.textbook) {
    unit.textbook.exercises = unit.textbook.exercises.filter(item => item.wordId !== wordId && item.knowledgeId !== `word:${wordId}`)
    unit.textbook.expansions = unit.textbook.expansions.filter(item => !item.relatedWordIds.includes(wordId))
  }
  next.words = next.words.filter(item => item.id !== wordId)
  delete next.wordProgress[wordId]
  unit.wordIds.forEach((item, order) => { required(next.words.find(entry => entry.id === item), '单词').order = order })
  if (unit.wordIds.length === 0) unit.status = 'draft'
  invalidateUnitLessons(next, unit.id)
  if (next.activeSession && (next.activeSession.newWordIds.includes(wordId) || next.activeSession.reviewWordIds.includes(wordId)
    || next.activeSession.questionPlan.some(item => item.wordId === wordId || item.optionIds?.includes(wordId)))) delete next.activeSession
  return next
}

export function moveWord(data: AppData, wordId: string, toIndex: number): AppData {
  const next = clone(data)
  const word = required(next.words.find(item => item.id === wordId), '单词')
  const unit = required(next.units.find(item => item.id === word.unitId), '单元')
  const from = unit.wordIds.indexOf(wordId)
  if (toIndex < 0 || toIndex >= unit.wordIds.length || from < 0) return next
  unit.wordIds.splice(from, 1)
  unit.wordIds.splice(toIndex, 0, wordId)
  unit.wordIds.forEach((item, order) => { required(next.words.find(entry => entry.id === item), '单词').order = order })
  invalidateUnitLessons(next, unit.id)
  return next
}

export function addPattern(data: AppData, unitId: string, input: PatternInput): AppData {
  const next = clone(data)
  const unit = required(next.units.find(item => item.id === unitId), '单元')
  const pattern: SentencePattern = {
    id: id(), unitId, template: requireText(input.template, '句型'), chinese: clean(input.chinese ?? ''),
    examples: (input.examples ?? []).map(clean).filter(Boolean), order: unit.sentencePatternIds.length,
    compatibleWordTypes: input.compatibleWordTypes ?? [], difficulty: input.difficulty ?? 1,
  }
  next.sentencePatterns.push(pattern)
  unit.sentencePatternIds.push(pattern.id)
  return next
}

export function editPattern(data: AppData, patternId: string, input: PatternInput): AppData {
  const next = clone(data)
  const pattern = required(next.sentencePatterns.find(item => item.id === patternId), '句型')
  pattern.template = requireText(input.template, '句型')
  pattern.chinese = clean(input.chinese ?? '')
  pattern.examples = (input.examples ?? []).map(clean).filter(Boolean)
  if (input.compatibleWordTypes !== undefined) pattern.compatibleWordTypes = [...input.compatibleWordTypes]
  if (input.difficulty !== undefined) pattern.difficulty = input.difficulty
  return next
}

export function deletePattern(data: AppData, patternId: string): AppData {
  const next = clone(data)
  const pattern = required(next.sentencePatterns.find(item => item.id === patternId), '句型')
  const unit = required(next.units.find(item => item.id === pattern.unitId), '单元')
  unit.sentencePatternIds = unit.sentencePatternIds.filter(item => item !== patternId)
  next.sentencePatterns = next.sentencePatterns.filter(item => item.id !== patternId)
  unit.sentencePatternIds.forEach((item, order) => { required(next.sentencePatterns.find(entry => entry.id === item), '句型').order = order })
  return next
}

export function parseBulkWords(raw: string): WordInput[] {
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length === 0) throw new Error('请先粘贴单词')
  return lines.map((line, index) => {
    const columns = line.split(line.includes('\t') ? '\t' : '|').map(clean)
    if (columns.length < 2 || columns.length > 4 || !columns[0] || !columns[1]) {
      throw new Error(`第 ${index + 1} 行格式不正确，请使用 英文 | 中文 | 音标 | 例句`)
    }
    return { english: columns[0], chinese: columns[1], phonetic: columns[2] ?? '', example: columns[3] ?? '' }
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const optionalText = (value: unknown) => value === undefined || typeof value === 'string'
const themes: UnitTheme[] = ['home', 'school', 'animals', 'food', 'colors', 'forest', 'beach', 'travel', 'custom']
const wordTypes: WordType[] = ['noun', 'animal', 'food', 'person', 'school', 'color', 'number', 'verb', 'adjective', 'other']

export function parseCourseImport(raw: string): CourseImport {
  let value: unknown
  try { value = JSON.parse(raw) as unknown } catch { throw new Error('JSON 格式不正确') }
  if (!isRecord(value) || !isRecord(value.course) || !isText(value.course.title)
    || !optionalText(value.course.description) || !Array.isArray(value.units)) throw new Error('缺少有效的 course 或 units')
  const sourceIds = new Set<string>()
  const checkId = (value: unknown) => {
    if (value === undefined) return
    if (!validSourceId(value) || sourceIds.has(value)) throw new Error('教材中存在无效或重复 ID')
    sourceIds.add(value)
  }
  checkId(value.course.id)
  for (const [unitIndex, unit] of value.units.entries()) {
    if (!isRecord(unit) || !isText(unit.title) || !themes.includes(unit.theme as UnitTheme)
      || !Array.isArray(unit.words) || !Array.isArray(unit.sentencePatterns)
      || unit.learningObjectives !== undefined && (!Array.isArray(unit.learningObjectives) || !unit.learningObjectives.every(isText))) throw new Error(`第 ${unitIndex + 1} 个单元格式不正确`)
    const englishValues = new Set<string>()
    checkId(unit.id)
    for (const [wordIndex, word] of unit.words.entries()) {
      if (!isRecord(word) || !isText(word.english) || !isText(word.chinese)
        || !['phonetic', 'example', 'exampleChinese'].every(key => optionalText(word[key]))
        || (word.wordType !== undefined && !wordTypes.includes(word.wordType as WordType))) throw new Error(`第 ${unitIndex + 1} 个单元的第 ${wordIndex + 1} 个单词格式不正确`)
      const english = (word.english as string).trim().toLowerCase()
      if (englishValues.has(english)) throw new Error(`第 ${unitIndex + 1} 个单元有重复英文单词`)
      englishValues.add(english)
      checkId(word.id)
      if (word.learningPolicy !== undefined && !validLearningPolicy(word.learningPolicy)) throw new Error('教学要求无效：不适用能力必须有明确原因')
      if (word.textbook !== undefined && !validTextbookWord(word.textbook)) throw new Error('教材页码、核心词标记或学习提示无效')
    }
    for (const pattern of unit.sentencePatterns) {
      if (!isRecord(pattern) || !isText(pattern.template) || !optionalText(pattern.chinese)
        || (pattern.examples !== undefined && (!Array.isArray(pattern.examples) || !pattern.examples.every(isText)))
        || pattern.compatibleWordTypes !== undefined && (!Array.isArray(pattern.compatibleWordTypes) || !pattern.compatibleWordTypes.every(type => wordTypes.includes(type as WordType)))
        || pattern.difficulty !== undefined && (typeof pattern.difficulty !== 'number' || !Number.isFinite(pattern.difficulty) || pattern.difficulty < 1 || pattern.difficulty > 5)) throw new Error(`第 ${unitIndex + 1} 个单元的句型格式不正确`)
    }
    if (unit.textbook !== undefined) {
      if (!unit.id || unit.words.some(word => !isRecord(word) || !validSourceId(word.id))) throw new Error('含对话或练习的教材须提供稳定的单元和词条 ID')
      checkTextbookUnit(unit.textbook, unit.words.map(word => (word as Record<string, unknown>).id as string))
      for (const entry of [...unit.textbook.dialogues, ...unit.textbook.exercises]) checkId(entry.id)
    }
  }
  const source = value as unknown as CourseImport
  return {
    course: { id: source.course.id, title: source.course.title, description: source.course.description },
    units: source.units.map(unit => ({
      id: unit.id, title: unit.title, theme: unit.theme, textbook: unit.textbook ? structuredClone(unit.textbook) : undefined, learningObjectives: unit.learningObjectives,
      words: unit.words.map(word => ({ id: word.id, learningPolicy: word.learningPolicy, textbook: word.textbook ? { ...word.textbook } : undefined, english: word.english, chinese: word.chinese, phonetic: word.phonetic, example: word.example, exampleChinese: word.exampleChinese, wordType: word.wordType })),
      sentencePatterns: unit.sentencePatterns.map(pattern => ({ template: pattern.template, chinese: pattern.chinese, examples: pattern.examples ?? [], compatibleWordTypes: pattern.compatibleWordTypes, difficulty: pattern.difficulty })),
    })),
  }
}

export function importCourse(data: AppData, input: CourseImport, options: { allowSameTitle?: boolean } = {}): AppData {
  input = parseCourseImport(JSON.stringify(input))
  const ids = new Set([...data.courses, ...data.units, ...data.words, ...data.sentencePatterns,
    ...data.units.flatMap(unit => [...(unit.textbook?.dialogues ?? []), ...(unit.textbook?.exercises ?? [])])].map(item => item.id))
  const incoming = [input.course.id, ...input.units.flatMap(unit => [unit.id, ...unit.words.map(word => word.id),
    ...(unit.textbook?.dialogues.map(item => item.id) ?? []), ...(unit.textbook?.exercises.map(item => item.id) ?? [])])].filter((id): id is string => !!id)
  if (incoming.some(id => ids.has(id))) throw new Error('这份教材已导入，或教材 ID 已存在。已保留原教材和学习记录；请到教材编辑查看。')
  if (!options.allowSameTitle && data.courses.some(course => course.title.trim().toLowerCase() === input.course.title.trim().toLowerCase())) throw new Error('已有同名课程。请选择保留原教材，或明确选择作为独立课程导入；不会覆盖学习记录。')
  let next = createCourse(data, input.course.title, input.course.description, input.course.id)
  const courseId = next.userProgress.activeCourseId!
  for (const inputUnit of input.units) {
    next = createUnit(next, courseId, inputUnit.title, inputUnit.theme, inputUnit.learningObjectives, inputUnit.id)
    const unitId = next.courses.find(course => course.id === courseId)!.unitIds.at(-1)!
    next = addWords(next, unitId, inputUnit.words)
    for (const pattern of inputUnit.sentencePatterns) next = addPattern(next, unitId, pattern)
    if (inputUnit.textbook) next.units.find(unit => unit.id === unitId)!.textbook = structuredClone(inputUnit.textbook)
    if (inputUnit.words.length > 0) next = editUnit(next, unitId, inputUnit.title, inputUnit.theme, 'ready')
  }
  return next
}
