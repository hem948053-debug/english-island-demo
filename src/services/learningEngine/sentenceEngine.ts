import type { AppData } from '../../types/app'
import type { SentencePattern, Word, WordType } from '../../types/content'
import type { Question, SentenceScaffold } from '../../types/learning'
import { generateSentence, generateSentenceChinese, getArticle, getPlural, inferWordType, uncountableWords } from '../sentenceGeneratorService'
import { hasVisual } from '../visualService'
import { localDate } from '../dateService'
import { isSimplePrimarySentence } from '../../utils/simpleSentence'
import { requiresAudioEvidence, validAudioEvidence } from './audioEvidence'

export interface ResolvedSentence {
  english: string
  chinese: string
  source: 'manual' | 'unit-pattern' | 'word-type' | 'fallback'
  patternId?: string
}

const nominal: WordType[] = ['animal', 'noun', 'food', 'school', 'person']
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function sentenceTargetForm(sentence: string, word: Word): string | undefined {
  const forms = [...new Set([word.english.trim(), getPlural(word.english)].filter((value): value is string => !!value))]
  return sentence.match(new RegExp(`(?<![a-z'])\\b(${forms.map(escapeRegExp).join('|')})\\b(?!['a-z])`, 'i'))?.[0]
}

export function isShortSentence(sentence: string): boolean {
  return isSimplePrimarySentence(sentence)
}

/** Expand only known grammatical frames. Unsupported teacher templates remain stored unchanged. */
function expandPattern(pattern: SentencePattern, word: Word, type: WordType): string | undefined {
  const frame = pattern.template.trim().replace(/\s+/g, ' ')
  const value = word.english.trim()
  if (!/^[a-z]+(?: [a-z]+)*$/i.test(value)) return undefined
  const mass = uncountableWords.has(value.toLowerCase())
  if (/^(This is|I have) an? ___\.$/.test(frame) && nominal.includes(type) && !mass) {
    return `${frame.startsWith('I have') ? 'I have' : 'This is'} ${getArticle(value)} ${value}.`
  }
  if (frame === 'This is my ___.' && ['person', 'school', 'noun'].includes(type)) return `This is my ${value}.`
  if (frame === 'I like ___.' && nominal.includes(type)) {
    const form = mass ? value : getPlural(value)
    return form ? `I like ${form}.` : undefined
  }
  if (frame === 'I can ___.' && type === 'verb') return `I can ${value}.`
  if (frame === 'It is ___.' && ['color', 'adjective'].includes(type)) return `It is ${value}.`
  if (frame === 'The number is ___.' && type === 'number') return `The number is ${value}.`
  return undefined
}

function knownTranslation(sentence: string, word: Word, type: WordType): string {
  const form = sentenceTargetForm(sentence, word)
  if (!form) return ''
  const meaning = word.chinese.trim()
  if (sentence === `This is ${getArticle(form)} ${form}.`) return type === 'animal' ? `这是一只${meaning}。` : `这是${meaning}。`
  if (uncountableWords.has(form.toLowerCase()) && sentence === `This is ${form}.`) return `这是${meaning}。`
  if (sentence === `I have ${getArticle(form)} ${form}.`) return type === 'animal' ? `我有一只${meaning}。` : `我有${meaning}。`
  if (sentence === `This is my ${form}.`) return `这是我的${meaning}。`
  if (sentence === `I like ${form}.`) return `我喜欢${meaning}。`
  if (sentence === `I can ${form}.`) return `我会${meaning}。`
  if (sentence === `It is ${form}.`) return `它是${meaning}的。`
  if (sentence === `The number is ${form}.`) return `这个数字是${meaning}。`
  return ''
}

function patternTranslation(pattern: SentencePattern, sentence: string, word: Word, type: WordType): string {
  const text = pattern.chinese?.trim()
  // Only a real slot is substituted. A fixed translation may belong to another example.
  if (text && sentence === expandPattern(pattern, word, type) && (text.match(/___|……|…/g) ?? []).length === 1) {
    return text.replace(/___|……|…/, word.chinese).replace(/[。.!！?？]*$/, '。')
  }
  return knownTranslation(sentence, word, type)
}

/** Pure, deterministic priority resolver; never writes textbook fields or an existing question plan. */
export function resolveSentence(data: Pick<AppData, 'units' | 'sentencePatterns'>, word: Word): ResolvedSentence {
  const theme = data.units.find(unit => unit.id === word.unitId)?.theme
  const type = inferWordType(word, theme)
  if (word.example?.trim() && word.exampleSource !== 'auto') {
    const english = word.example.trim()
    return { english, chinese: word.exampleChinese?.trim() || knownTranslation(english, word, type), source: 'manual' }
  }
  const patterns = data.sentencePatterns.filter(pattern => pattern.unitId === word.unitId
    && (!pattern.compatibleWordTypes.length || pattern.compatibleWordTypes.includes(type)))
    .sort((a, b) => a.difficulty - b.difficulty || a.order - b.order || a.id.localeCompare(b.id))
  for (const pattern of patterns) {
    const english = pattern.examples.find(text => {
      if (!isShortSentence(text) || !sentenceTargetForm(text, word)) return false
      const article = text.match(new RegExp(`\\b(a|an) (${escapeRegExp(word.english.trim())})\\b`, 'i'))
      return !article || !uncountableWords.has(word.english.toLowerCase()) && article[1].toLowerCase() === getArticle(word.english)
    })?.trim()
      ?? expandPattern(pattern, word, type)
    if (english && isShortSentence(english)) return { english, chinese: patternTranslation(pattern, english, word, type), source: 'unit-pattern', patternId: pattern.id }
  }
  const english = generateSentence(word, theme)
  return { english, chinese: knownTranslation(english, word, type) || generateSentenceChinese(word, theme), source: type === 'other' ? 'fallback' : 'word-type' }
}

/** Ability is sampled at question creation and saved, so refresh cannot raise the difficulty. */
export function sentenceScaffold(data: AppData, word: Word): SentenceScaffold {
  const progress = data.wordProgress[word.id]
  if (!progress || progress.sentence < 2) return 'bilingual'
  const latestError = progress.recentErrors.filter(error => error.skill === 'sentence').sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt)).at(-1)
  const successfulDates = [...new Set([...data.sessionHistory, ...(data.activeSession ? [data.activeSession] : [])]
    .flatMap(session => session.answers.filter(answer => answer.wordId === word.id && answer.skill === 'sentence'
      && answer.correct && !answer.hintUsed && answer.attemptNumber === 1 && answer.evidenceSource !== 'legacy'
      && (() => { const question = session.questionPlan.find(item => item.id === answer.questionId); return !question || !requiresAudioEvidence(question) || validAudioEvidence(answer.audioEvidence, question.id, question.audioText, session.id) })()
      && (!latestError || Date.parse(answer.answeredAt) > Date.parse(latestError.answeredAt)) && Number.isFinite(Date.parse(answer.answeredAt)))
      .map(answer => localDate(new Date(answer.answeredAt)))))]
  if (latestError && !successfulDates.length) return 'bilingual'
  if (progress.sentence >= 3.5 && successfulDates.length >= 3 && hasVisual(word)) return 'context'
  return 'audio'
}

export function sentenceSupports(question: Question, feedback?: 'correct' | 'retry' | 'reveal') {
  const restored = (question.attempts ?? 0) > 0 && feedback !== 'correct'
  const level = question.sentenceScaffold ?? 'bilingual'
  return { chinese: level === 'bilingual' || restored || feedback === 'correct', audio: level !== 'context' || restored || !!feedback }
}
