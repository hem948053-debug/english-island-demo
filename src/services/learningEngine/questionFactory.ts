import type { AppData } from '../../types/app'
import type { Word } from '../../types/content'
import type { Question } from '../../types/learning'
import { getPlural, inferWordType } from '../sentenceGeneratorService'
import { hasVisual } from '../visualService'
import { isShortSentence, resolveSentence, sentenceScaffold, sentenceTargetForm } from './sentenceEngine'

export type ExerciseType = 'image-word' | 'chinese-word' | 'listen-image' | 'listen-word'
  | 'missing-letter' | 'missing-letters' | 'letter-order' | 'full-spelling' | 'sentence-fill' | 'sentence-listening' | 'sentence-order'
export const EXERCISE_TYPES: ExerciseType[] = ['image-word', 'chinese-word', 'listen-image', 'listen-word', 'missing-letter', 'missing-letters', 'letter-order', 'full-spelling', 'sentence-fill', 'sentence-listening', 'sentence-order']

export function exerciseType(question: Pick<Question, 'type' | 'variant' | 'textbook'>): string {
  if (question.textbook) return `textbook-${question.textbook.skill}-${question.variant ?? 'choice'}`
  if (question.type === 'spell') return 'missing-letter'
  if (question.type === 'sentence') return question.variant === 'listen' ? 'sentence-listening' : question.variant === 'order' ? 'sentence-order' : 'sentence-fill'
  if (question.type === 'adventure') return question.variant === 'visual' ? 'listen-image' : question.variant === 'blank' ? 'missing-letter' : 'chinese-word'
  return question.type
}

function hash(value: string): number {
  let result = 2166136261
  for (const character of value) result = Math.imul(result ^ character.charCodeAt(0), 16777619)
  return result >>> 0
}

export function courseWordPool(data: AppData, word: Word): Word[] {
  const courseId = data.units.find(unit => unit.id === word.unitId)?.courseId
  const units = new Set(data.units.filter(unit => unit.courseId === courseId && unit.status === 'ready').map(unit => unit.id))
  return data.words.filter(item => units.has(item.unitId))
}

/** Ranking survives option shuffling: lower-priority words never displace a same-unit distractor. */
export function rankedDistractors(data: AppData, word: Word, pool: Word[], seed: string): Word[] {
  const wordType = inferWordType(word, data.units.find(unit => unit.id === word.unitId)?.theme)
  const rank = (item: Word) => item.unitId === word.unitId ? 0
    : inferWordType(item, data.units.find(unit => unit.id === item.unitId)?.theme) === wordType && wordType !== 'other' ? 1
      : data.wordProgress[item.id]?.firstSeenAt || data.wordProgress[item.id]?.firstLearnedAt ? 2 : 3
  const used = new Set([word.english.trim().toLowerCase()])
  return pool.filter(item => item.id !== word.id && rank(item) < 3)
    .sort((a, b) => rank(a) - rank(b) || hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`) || a.id.localeCompare(b.id))
    .filter(item => { const spelling = item.english.trim().toLowerCase(); if (used.has(spelling)) return false; used.add(spelling); return true })
}

function options(correct: string, other: string[], seed: string, count = 4): string[] {
  const result = [...new Set(other.filter(value => value !== correct))].slice(0, count - 1)
  result.splice(hash(seed) % (result.length + 1), 0, correct)
  return result
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function sentenceFor(data: AppData, word: Word): string {
  return resolveSentence(data, word).english
}

export function buildWordQuestion(data: AppData, word: Word, type: ExerciseType, serial: number, seed = ''): Question | undefined {
  const id = `engine:${type}:${serial}:${word.id}`
  const key = `${seed}:${id}`
  const pool = courseWordPool(data, word)
  const distractors = rankedDistractors(data, word, pool, key)
  const base = { id, wordId: word.id, attempts: 0 }
  if (['image-word', 'chinese-word', 'listen-image', 'listen-word'].includes(type)) {
    if (type === 'image-word' && !hasVisual(word) || type === 'listen-image' && !hasVisual(word)) return undefined
    const meaning = (item: Word) => item.chinese.replace(/[\s，,。.!！?？]/g, '')
    const others = type === 'listen-image' ? distractors.filter(hasVisual) : type === 'chinese-word' ? distractors.filter(item => meaning(item) !== meaning(word)) : distractors
    if (!others.length) return undefined
    const prompts = { 'image-word': '看图片，选择正确的单词', 'chinese-word': `“${word.chinese}” 的英文是什么？`,
      'listen-image': '听一听，选出正确图片', 'listen-word': '听一听，选出听到的单词' }
    const choiceType = type as keyof typeof prompts
    return { ...base, type: choiceType, prompt: prompts[choiceType], correctAnswer: word.id,
      optionIds: options(word.id, others.map(item => item.id), key), variant: type === 'image-word' || type === 'listen-image' ? 'visual' : 'choice',
      audioText: type.startsWith('listen') ? word.english : undefined, slowAudioEnabled: type.startsWith('listen') }
  }
  if (['missing-letter', 'missing-letters', 'letter-order', 'full-spelling'].includes(type)) {
    const spelling = word.english.trim()
    if (!/^[a-z]+$/i.test(spelling)) return undefined
    if (type === 'full-spelling') return { ...base, type, variant: 'text', prompt: '看图片，写出这个单词', correctAnswer: spelling.toLowerCase() }
    if (type === 'letter-order') {
      const letters = spelling.toLowerCase().split('')
      const shuffled = [...letters].sort((a, b) => hash(`${key}:${a}`) - hash(`${key}:${b}`))
      if (shuffled.join('') === letters.join('')) shuffled.reverse()
      return { ...base, type, variant: 'order', prompt: '点字母，拼出这个单词', correctAnswer: JSON.stringify(letters), optionIds: shuffled }
    }
    if (type === 'missing-letters') {
      if (spelling.length < 4) return undefined
      const positions = [1, Math.max(2, spelling.length - 2)]
      const answer = positions.map(index => spelling[index].toLowerCase()).join('')
      return { ...base, type, variant: 'blank', prompt: `补上缺少的字母：${spelling.split('').map((letter, index) => positions.includes(index) ? '_' : letter).join('')}`,
        correctAnswer: answer, optionIds: options(answer, ['a', 'e', 'o'].map(letter => letter + answer[1]), key, 3) }
    }
    const position = Math.min(spelling.length - 1, Math.max(1, Math.floor(spelling.length / 2)))
    const answer = spelling[position].toLowerCase()
    return { ...base, type: 'spell', variant: 'blank', prompt: `补上缺少的字母：${spelling.slice(0, position)}_${spelling.slice(position + 1)}`,
      correctAnswer: answer, optionIds: options(answer, ['a', 'o', 'e', 'i', 'u', 'r', 'n', 't'].sort((a, b) => hash(`${key}:${a}`) - hash(`${key}:${b}`)), key, 3) }
  }
  const resolved = resolveSentence(data, word)
  const sentence = resolved.english
  const chunks = sentence.trim().split(/\s+/)
  if (!isShortSentence(sentence)) return undefined
  const plural = getPlural(word.english)
  const match = sentence.match(new RegExp(`(?<![a-z'])\\b(${[word.english, plural].filter(Boolean).map(value => escapeRegExp(value!)).join('|')})\\b(?!['a-z])`, 'i'))
  if (!match) return undefined
  if (type === 'sentence-order') {
    const shuffled = [...chunks].sort((a, b) => hash(`${key}:${a}`) - hash(`${key}:${b}`))
    if (shuffled.join(' ') === chunks.join(' ')) shuffled.reverse()
    return { ...base, type: 'sentence', variant: 'order', prompt: '按顺序点词块，拼出句子',
      correctAnswer: JSON.stringify(chunks), optionIds: shuffled, audioText: sentence, slowAudioEnabled: true,
      chineseClue: resolved.chinese || `想一想：${word.chinese}`, sentenceScaffold: sentenceScaffold(data, word) }
  }
  if (type === 'sentence-listening') {
    const otherSentences = distractors.map(item => {
      const text = sentenceFor(data, item)
      return sentenceTargetForm(text, item) ? text : ''
    }).filter(text => text !== sentence && isShortSentence(text))
    if (!otherSentences.length) return undefined
    return { ...base, type: 'sentence', variant: 'listen', prompt: '听一听，选出听到的句子', correctAnswer: sentence,
      optionIds: options(sentence, otherSentences, key, 3), audioText: sentence, slowAudioEnabled: true }
  }
  const answer = match[0]
  const frame = sentence.replace(match[0], '____').toLowerCase()
  const alternatives = distractors.map(item => {
    // Reuse an attested form in the same grammatical frame; article/verb clues should not give the answer away.
    const example = sentenceFor(data, item)
    const form = sentenceTargetForm(example, item)
    return form && example.replace(form, '____').toLowerCase() === frame ? form : undefined
  }).filter((value): value is string => !!value)
  if (!alternatives.length) return undefined
  return { ...base, type: 'sentence', variant: 'blank', prompt: `填一填：${sentence.slice(0, match.index)}____${sentence.slice(match.index! + answer.length)}`,
    correctAnswer: answer, optionIds: options(answer, alternatives, key, 3) }
}
