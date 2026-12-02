import { describe, expect, it } from 'vitest'
import type { Word } from '../types/content'
import { generateSentence, generateSentenceChinese, getArticle, getPlural, inferWordType } from './sentenceGeneratorService'

const word = (english: string, extra: Partial<Word> = {}): Word => ({
  id: english, english, chinese: english, unitId: 'unit', order: 0,
  createdAt: '', updatedAt: '', ...extra,
})

describe('sentence generation', () => {
  it('prefers a textbook example', () => expect(generateSentence(word('cat', { example: 'Look at the cat.' }), 'animals')).toBe('Look at the cat.'))
  it('makes a short Chinese gloss for generated sentences', () => {
    expect(generateSentenceChinese(word('cat', { chinese: '猫' }), 'animals')).toBe('这是一只猫。')
    expect(generateSentenceChinese(word('cat', { chinese: '猫', example: 'Look at the cat.' }), 'animals')).toBe('')
  })
  it('uses simple templates for each type', () => {
    expect(generateSentence(word('cat'), 'animals')).toBe('This is a cat.')
    expect(generateSentence(word('apple'), 'food')).toBe('I like apples.')
    expect(generateSentence(word('bread'), 'food')).toBe('I like bread.')
    expect(generateSentence(word('mother'), 'home')).toBe('This is my mother.')
    expect(generateSentence(word('pencil'), 'school')).toBe('This is my pencil.')
    expect(generateSentence(word('red'), 'colors')).toBe('It is red.')
    expect(generateSentence(word('three'))).toBe('The number is three.')
    expect(generateSentence(word('swim'))).toBe('I can swim.')
    expect(generateSentence(word('big'))).toBe('It is big.')
    expect(generateSentence(word('umbrella'))).toBe('This is an umbrella.')
  })
  it('uses explicit type before category and theme', () => {
    expect(inferWordType(word('blue', { wordType: 'noun', category: 'color' }), 'colors')).toBe('noun')
    expect(inferWordType(word('kitten', { category: '动物' }))).toBe('animal')
  })
  it('handles articles and cautious plurals', () => {
    expect(getArticle('apple')).toBe('an')
    expect(getArticle('dog')).toBe('a')
    expect(getArticle('hour')).toBe('an')
    expect(getArticle('unicorn')).toBe('a')
    expect(getPlural('child')).toBe('children')
    expect(getPlural('sheep')).toBe('sheep')
    expect(getPlural('apple')).toBe('apples')
    expect(getPlural('knife')).toBeUndefined()
  })
})
