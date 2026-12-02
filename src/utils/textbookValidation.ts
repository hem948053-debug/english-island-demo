import type { TextbookUnit, TextbookWord } from '../types/content'

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const id = (v: unknown): v is string => text(v) && /^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,159}$/.test(v)
const page = (v: unknown) => Number.isInteger(v) && (v as number) > 0
export const validSourceId = id
export function validTextbookWord(v: unknown): v is TextbookWord {
  return record(v) && page(v.page) && typeof v.core === 'boolean' && ['word', 'expression'].includes(String(v.kind)) && text(v.hint)
}

/** Shared by the import boundary and backup validation; never trusts extra JSON fields. */
export function checkTextbookUnit(v: unknown, wordIds: string[]): asserts v is TextbookUnit {
  const fail = (why: string): never => { throw new Error(`教材内容：${why}`) }
  if (!record(v) || !text(v.edition) || !text(v.bigQuestion) || !Array.isArray(v.letters)
    || !v.letters.every(letter => typeof letter === 'string' && /^[A-Z]$/.test(letter)) || new Set(v.letters).size !== v.letters.length
    || !Array.isArray(v.dialogues) || !Array.isArray(v.exercises) || !Array.isArray(v.expansions)) fail('版本、字母或内容列表无效')
  const value = v as Record<string, unknown> & { dialogues: unknown[]; exercises: unknown[]; expansions: unknown[]; letters: string[] }
  const dialogueIds = new Set<string>()
  const exerciseIds = new Set<string>()
  for (const d of value.dialogues) {
    if (!record(d) || !id(d.id) || dialogueIds.has(d.id) || !text(d.title) || !page(d.page)
      || !['textbook', 'practice'].includes(String(d.source)) || !text(d.roleHint) || !Array.isArray(d.lines) || !d.lines.length
      || !d.lines.every(line => record(line) && text(line.speaker) && text(line.english) && text(line.chinese))) fail('对话字段或重复 ID 无效')
    dialogueIds.add((d as { id: string }).id)
  }
  for (const q of value.exercises) {
    if (!record(q) || !id(q.id) || exerciseIds.has(q.id) || !['vocabulary', 'communication', 'letters'].includes(String(q.section))
      || !['choice', 'order'].includes(String(q.kind)) || !['meaning', 'listening', 'spelling', 'sentence'].includes(String(q.skill))
      || q.source !== 'practice' || !text(q.prompt) || !text(q.explanation) || !text(q.knowledgeId)
      || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6 || !q.options.every(text)
      || new Set(q.options).size !== q.options.length || !text(q.answer)
      || q.audioText !== undefined && !text(q.audioText) || q.answerAudioText !== undefined && !text(q.answerAudioText)) fail('练习字段、题目 ID 或选项无效')
    const item = q as Record<string, unknown> & { id: string; options: string[]; answer: string; knowledgeId: string }
    exerciseIds.add(item.id)
    if (item.wordId !== undefined && (!text(item.wordId) || !wordIds.includes(item.wordId))) fail(`题目 ${item.id} 引用了无效词条 ID`)
    if (item.dialogueId !== undefined && (!text(item.dialogueId) || !dialogueIds.has(item.dialogueId))) fail(`题目 ${item.id} 引用了无效对话 ID`)
    const knowledge = item.knowledgeId
    if (!(knowledge.startsWith('word:') && wordIds.includes(knowledge.slice(5))
      || knowledge.startsWith('dialogue:') && dialogueIds.has(knowledge.slice(9))
      || knowledge.startsWith('letter:') && value.letters.includes(knowledge.slice(7))
      || knowledge === 'letters:order' && value.letters.length > 1)) fail(`题目 ${item.id} 知识点引用无效`)
    if (item.kind === 'choice') { if (!item.options.includes(item.answer)) fail(`题目 ${item.id} 正确答案不在选项中`) }
    else {
      let answer: unknown
      try { answer = JSON.parse(item.answer) } catch { fail(`题目 ${item.id} 排序答案无效`) }
      if (!Array.isArray(answer) || !answer.every(text) || [...answer].sort().join('\0') !== [...item.options].sort().join('\0')) fail(`题目 ${item.id} 排序答案与选项不一致`)
    }
  }
  for (const e of value.expansions) if (!record(e) || !text(e.english) || !text(e.chinese) || !text(e.hint)
    || !Array.isArray(e.relatedWordIds) || !e.relatedWordIds.length || !e.relatedWordIds.every(word => typeof word === 'string' && wordIds.includes(word))) fail('拓展表达引用无效')
}
