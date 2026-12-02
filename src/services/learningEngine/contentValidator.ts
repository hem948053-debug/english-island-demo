import type { AppData } from '../../types/app'
import type { Word, WordType } from '../../types/content'
import { inferWordType } from '../sentenceGeneratorService'
import { hasVisual } from '../visualService'
import { isShortSentence, resolveSentence, sentenceTargetForm } from './sentenceEngine'

export interface ContentIssue { key: string; unitId: string; wordId?: string; severity: 'error' | 'warning'; code: string; message: string; acknowledged?: boolean }
const types: WordType[] = ['noun', 'animal', 'food', 'person', 'school', 'color', 'number', 'verb', 'adjective', 'other']
const animals = new Set('cat dog bird fish rabbit panda monkey tiger elephant duck bear lion frog horse mouse sheep cow pig chicken goat giraffe zebra'.split(' '))
const foods = new Set('apple banana pear grape peach carrot egg cookie bread rice milk water juice cheese meat soup'.split(' '))
const themeTypes: Record<string, WordType> = { animals: 'animal', school: 'school', home: 'person', food: 'food', colors: 'color' }

export function contentIssues(data: AppData, unitId: string): ContentIssue[] {
  const unit = data.units.find(item => item.id === unitId)
  if (!unit) return [{ key: unitId, unitId, severity: 'error', code: 'unit', message: '单元不存在' }]
  const issues: ContentIssue[] = []
  const add = (code: string, message: string, severity: ContentIssue['severity'], word?: Word) => {
    const key = JSON.stringify([code, unit.id, unit.theme, word?.id, word?.english, word?.chinese, word?.wordType, word?.category])
    issues.push({ key, unitId, wordId: word?.id, severity, code, message, acknowledged: unit.contentAcknowledgements?.includes(key) })
  }
  if (!data.courses.some(course => course.id === unit.courseId && course.unitIds.includes(unit.id))) add('relation', '课程与单元关系不一致', 'error')
  if (!unit.wordIds.length) add('empty', '单元还没有单词', 'error')
  for (const id of unit.wordIds) {
    const word = data.words.find(item => item.id === id)
    if (!word || word.unitId !== unit.id) { add('relation', `单词引用 ${id} 不属于当前单元`, 'error'); continue }
    const validEnglish = word.textbook?.kind === 'expression' ? /^[a-z][a-z '\-]*(?:, [a-z][a-z '\-]*)*[.!?]$/i.test(word.english.trim()) : /^[a-z][a-z '\-]*[a-z]$|^[a-z]$/i.test(word.english.trim())
    if (!validEnglish) add('english', `${word.english || '空单词'}：请检查英文拼写`, 'error', word)
    if (!word.chinese.trim()) add('chinese', `${word.english}：缺少中文含义`, 'error', word)
    if (word.wordType && !types.includes(word.wordType)) add('type', `${word.english}：单词类型无效`, 'error', word)
    const value = word.english.trim().toLowerCase()
    const semantic = word.wordType || word.category ? inferWordType(word) : animals.has(value) ? 'animal' : foods.has(value) ? 'food' : value === 'orange' ? 'other' : inferWordType(word)
    const expected = themeTypes[unit.theme]
    if (expected && !['other', 'noun'].includes(semantic) && semantic !== expected) add('theme', `${word.english} 可能与当前 ${unit.title} 单元主题不一致，请确认教材归属。`, 'warning', word)
    if (!hasVisual(word) && ['animal', 'noun', 'school', 'food', 'person'].includes(inferWordType(word, unit.theme))) add('image', `${word.english} 缺少配图，将使用文字题；建议补充清晰图片。`, 'warning', word)
    const sentence = resolveSentence(data, word)
    if (!isShortSentence(sentence.english) || !sentenceTargetForm(sentence.english, word)) add('example', `${word.english} 的例句不适合3–6词练习，将跳过该词的句子题。`, 'warning', word)
    if (!sentence.chinese) add('translation', `${word.english} 的教材例句没有可靠中文译文，可在编辑中补充。`, 'warning', word)
  }
  for (const id of unit.sentencePatternIds) {
    const pattern = data.sentencePatterns.find(item => item.id === id)
    if (!pattern || pattern.unitId !== unit.id) add('pattern', `句型引用 ${id} 不属于当前单元`, 'error')
    else if (!pattern.template.trim() || pattern.difficulty < 1 || pattern.difficulty > 5 || pattern.compatibleWordTypes.some(type => !types.includes(type))) add('pattern', `句型 ${pattern.template} 的类型或难度无效`, 'error')
  }
  return issues
}

export function lessonContentBlockers(data: AppData, unitId: string, wordIds: string[]) {
  return contentIssues(data, unitId).filter(issue => (!issue.wordId || wordIds.includes(issue.wordId))
    && (issue.severity === 'error' || issue.code === 'theme' && !issue.acknowledged))
}

export function acknowledgeThemeWarnings(data: AppData, unitId: string): AppData {
  const keys = contentIssues(data, unitId).filter(issue => issue.code === 'theme').map(issue => issue.key)
  const next = structuredClone(data)
  const unit = next.units.find(item => item.id === unitId)
  if (!unit) throw new Error('单元不存在')
  unit.contentAcknowledgements = keys
  return next
}
