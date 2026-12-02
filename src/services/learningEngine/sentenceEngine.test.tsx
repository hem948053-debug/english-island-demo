import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AppData } from '../../types/app'
import type { Word, WordType } from '../../types/content'
import { AnswerCard } from '../../components/learning/AnswerCard'
import { sentenceFixture, setSentenceAbility, orderSession, runSentenceEngineScenario } from '../../testing/sentenceEngineScenario'
import { isAppData } from '../../utils/validation'
import { addWords, editWord } from '../contentService'
import { beginSession, retryQuestion } from '../sessionService'
import { canSubmitQuestionAnswer } from '../questionService'
import { getPlural } from '../sentenceGeneratorService'
import { buildWordQuestion } from './questionFactory'
import { isShortSentence, resolveSentence, sentenceScaffold, sentenceSupports } from './sentenceEngine'

function customWord(english: string, chinese: string, wordType?: WordType): Word {
  return { ...sentenceFixture().words[0], english, chinese, wordType, example: '', exampleSource: 'auto' }
}
const noOp = () => {}
function renderOrder(data: AppData, feedback?: 'correct' | 'retry' | 'reveal', selected?: string) {
  const question = data.activeSession?.questionPlan[0] ?? buildWordQuestion(data, data.words[0], 'sentence-order', 0)!
  return renderToStaticMarkup(<AnswerCard question={question} words={data.words} feedback={feedback} selected={selected ?? null}
    onSelect={noOp} onAudio={noOp} onSlowAudio={noOp} />)
}

describe('SentenceEngine priority and grammar', () => {
  it('preserves manual and legacy examples ahead of Unit patterns, including their Chinese', () => {
    const data = sentenceFixture()
    for (const exampleSource of ['manual', undefined] as const) {
      const word = { ...data.words[0], example: 'Look at the cat.', exampleChinese: '看看这只猫。', exampleSource }
      expect(resolveSentence(data, word)).toEqual({ english: 'Look at the cat.', chinese: '看看这只猫。', source: 'manual' })
    }
  })
  it('expands compatible Unit templates before automatic WordType examples without rewriting content', () => {
    const data = sentenceFixture()
    data.words[0].example = 'This is a cat.'
    const before = structuredClone(data)
    expect(resolveSentence(data, data.words[0])).toMatchObject({ english: 'I like cats.', chinese: '我喜欢猫。', source: 'unit-pattern', patternId: 'demo-this-is' })
    expect(data).toEqual(before)
    expect(buildWordQuestion(data, data.words[0], 'sentence-order', 0)).toMatchObject({ audioText: 'I like cats.', chineseClue: '我喜欢猫。' })
  })
  it('isolates Unit/type compatibility and orders eligible patterns by difficulty then order', () => {
    const data = sentenceFixture()
    data.sentencePatterns.unshift({ ...data.sentencePatterns[0], id: 'other-unit', unitId: 'other', difficulty: 1, template: 'This is a ___.' },
      { ...data.sentencePatterns[0], id: 'wrong-type', compatibleWordTypes: ['verb'], difficulty: 1, template: 'I can ___.' },
      { ...data.sentencePatterns[0], id: 'hard', difficulty: 5, template: 'This is a ___.' })
    expect(resolveSentence(data, data.words[0]).patternId).toBe('demo-this-is')
    data.sentencePatterns.find(pattern => pattern.id === 'hard')!.difficulty = 1
    data.sentencePatterns.find(pattern => pattern.id === 'hard')!.order = -1
    expect(resolveSentence(data, data.words[0]).english).toBe('This is a cat.')
  })
  it('repairs a/an in templates and rejects malformed recorded Unit articles', () => {
    const data = sentenceFixture()
    data.sentencePatterns[0] = { ...data.sentencePatterns[0], template: 'This is a ___.', examples: ['This is a apple.'], compatibleWordTypes: ['food'], chinese: '' }
    expect(resolveSentence(data, customWord('apple', '苹果', 'food')).english).toBe('This is an apple.')
    data.sentencePatterns[0].template = 'I have an ___.'
    data.sentencePatterns[0].compatibleWordTypes = ['animal']
    expect(resolveSentence(data, data.words[0]).english).toBe('I have a cat.')
  })
  it('handles irregular plurals and uncountables without inventing childs, sheeps, milks or rices', () => {
    const data = sentenceFixture()
    data.sentencePatterns[0].compatibleWordTypes = []
    for (const [english, expected] of [['child', 'children'], ['sheep', 'sheep'], ['milk', 'milk'], ['rice', 'rice']]) {
      expect(resolveSentence(data, customWord(english, english, 'noun')).english).toBe(`I like ${expected}.`)
    }
    expect(getPlural('milk')).toBeUndefined()
    data.sentencePatterns[0].template = 'This is a ___.'
    expect(resolveSentence(data, customWord('milk', '牛奶', 'food'))).toMatchObject({ english: 'I like milk.', chinese: '我喜欢牛奶。', source: 'word-type' })
  })
  it('uses safe type templates, then a generic fallback when patterns are unsuitable', () => {
    const data = sentenceFixture()
    data.sentencePatterns[0].template = 'Sometimes I really enjoy playing with ___ outside.'
    for (const [english, chinese, wordType, expected] of [
      ['mother', '妈妈', 'person', 'This is my mother.'], ['run', '跑步', 'verb', 'I can run.'],
      ['pencil', '铅笔', 'school', 'This is my pencil.'], ['red', '红色', 'color', 'It is red.'],
    ] as const) expect(resolveSentence(data, customWord(english, chinese, wordType))).toMatchObject({ english: expected, source: 'word-type' })
    data.units[0].theme = 'custom'
    expect(resolveSentence(data, customWord('umbrella', '雨伞'))).toMatchObject({ english: 'This is an umbrella.', source: 'fallback' })
  })
  it('reuses short target-specific Unit examples but never mistranslates unrelated frames', () => {
    const data = sentenceFixture()
    data.sentencePatterns[0].examples = ['I like dogs.', 'Look at the cat.']
    expect(resolveSentence(data, data.words[0])).toMatchObject({ english: 'Look at the cat.', chinese: '' })
    data.words[0].example = 'Look at the cat.'; data.words[0].exampleSource = 'manual'
    expect(resolveSentence(data, data.words[0]).chinese).toBe('')
  })
  it('stores resolved automatic examples on adult edits while retaining manual overrides', () => {
    let data = addWords(sentenceFixture(), 'demo-animals', [{ english: 'panda', chinese: '熊猫', wordType: 'animal' }])
    const panda = data.words.at(-1)!
    expect(panda).toMatchObject({ example: 'I like pandas.', exampleChinese: '我喜欢熊猫。', exampleSource: 'auto' })
    data = editWord(data, panda.id, { english: 'panda', chinese: '熊猫', example: 'This is a panda.', exampleChinese: '这是一只熊猫。' })
    expect(resolveSentence(data, data.words.at(-1)!)).toMatchObject({ english: 'This is a panda.', source: 'manual' })
  })
  it('does not replace unsuitable manual sentences with automatic questions', () => {
    const data = sentenceFixture()
    for (const example of ['Good morning.', 'I like the beautiful cat in my house.']) {
      data.words[0].example = example; data.words[0].exampleSource = 'manual'
      expect(resolveSentence(data, data.words[0]).english).toBe(example)
      expect(buildWordQuestion(data, data.words[0], 'sentence-order', 0)).toBeUndefined()
    }
    expect(isShortSentence('I like ___.')).toBe(false)
  })
  it('supports repeated word blocks as distinct occurrences', () => {
    const data = sentenceFixture()
    data.words[0] = { ...data.words[0], english: 'run', chinese: '跑步', wordType: 'verb', example: 'I think I can run.', exampleSource: 'manual' }
    const question = buildWordQuestion(data, data.words[0], 'sentence-order', 0)!
    expect(canSubmitQuestionAnswer(question, question.correctAnswer)).toBe(true)
    expect(canSubmitQuestionAnswer(question, JSON.stringify(['I', 'think', 'can', 'run.']))).toBe(false)
  })
  it('keeps fill distractors in the same grammatical frame and excludes unrelated listening examples', () => {
    const data = sentenceFixture()
    data.words[1].exampleSource = 'manual'; data.words[1].example = 'This is a dog.'
    data.words[2].exampleSource = 'manual'; data.words[2].example = 'I am very happy.'
    const fill = buildWordQuestion(data, data.words[0], 'sentence-fill', 0)!
    expect(fill.optionIds).toContain('cats')
    expect(fill.optionIds).not.toContain('dog'); expect(fill.optionIds).not.toContain('dogs')
    const listening = buildWordQuestion(data, data.words[0], 'sentence-listening', 0)!
    expect(listening.optionIds).not.toContain('I am very happy.')
  })
})

describe('SentenceEngine scaffolding and durable feedback', () => {
  it('shows Chinese/audio initially, audio only at skill 2, context after three independent successful days at skill 3.5', () => {
    const data = sentenceFixture()
    expect(sentenceScaffold(data, data.words[0])).toBe('bilingual')
    expect(renderOrder(data)).toContain('我喜欢猫。')
    setSentenceAbility(data, 2.5)
    expect(sentenceScaffold(data, data.words[0])).toBe('audio')
    const intermediate = renderOrder(data)
    expect(intermediate).not.toContain('我喜欢猫。'); expect(intermediate).toContain('听完整句子')
    expect(intermediate).not.toContain('sentence-visual')
    setSentenceAbility(data, 4, 3)
    expect(sentenceScaffold(data, data.words[0])).toBe('context')
    const advanced = renderOrder(data)
    expect(advanced).not.toContain('我喜欢猫。'); expect(advanced).not.toContain('听完整句子')
    expect(advanced).toContain('sentence-visual')
  })
  it('does not count hinted, legacy, second-attempt or same-day successes as three independent days', () => {
    for (const mode of ['hinted', 'legacy', 'second-attempt', 'same-day']) {
      const data = sentenceFixture(); setSentenceAbility(data, 4, 3)
      for (const session of data.sessionHistory) {
        const answer = session.answers[0]
        if (mode === 'hinted') answer.hintUsed = true
        if (mode === 'legacy') answer.evidenceSource = 'legacy'
        if (mode === 'second-attempt') answer.attemptNumber = 2
        if (mode === 'same-day') answer.answeredAt = '2026-10-01T12:00:00'
      }
      expect(sentenceScaffold(data, data.words[0])).toBe('audio')
    }
  })
  it('uses actual answer dates across midnight rather than the start date of sessions', () => {
    const data = sentenceFixture(); setSentenceAbility(data, 4, 3)
    data.sessionHistory.forEach(session => { session.date = '2026-10-01' })
    expect(sentenceScaffold(data, data.words[0])).toBe('context')
  })
  it('restores Chinese after recent sentence errors and uses audio when no picture is available', () => {
    const data = sentenceFixture(); setSentenceAbility(data, 4, 3)
    data.words[0].english = 'unillustrated'; delete data.words[0].imageMediaId
    expect(sentenceScaffold(data, data.words[0])).toBe('audio')
    data.wordProgress[data.words[0].id].recentErrors.push({ evidenceId: 'error', questionId: 'error', skill: 'sentence', date: '2026-10-08', answeredAt: '2026-10-08T12:00:00', attemptNumber: 1, hintUsed: false })
    expect(sentenceScaffold(data, data.words[0])).toBe('bilingual')
  })
  it('persists reduced support, restores it on wrong, and discounts corrected hinted evidence', () => {
    const initial = sentenceFixture(); setSentenceAbility(initial, 4, 3)
    let data = orderSession(initial)
    const question = data.activeSession!.questionPlan[0]
    const wrong = JSON.stringify((JSON.parse(question.correctAnswer) as string[]).reverse())
    data = submitQuestionAnswer(data, wrong, { date: '2026-10-08' }).data
    expect(data.activeSession!.answers.at(-1)?.hintUsed).toBe(false)
    expect(renderOrder(data, 'retry', wrong)).toContain('我喜欢猫。')
    data = retryQuestion(JSON.parse(JSON.stringify(data)) as AppData)
    expect(renderOrder(data)).toContain('我喜欢猫。')
    const before = data.wordProgress[data.words[0].id].sentence
    data = submitQuestionAnswer(data, question.correctAnswer, { date: '2026-10-08' }).data
    expect(data.activeSession!.answers.at(-1)).toMatchObject({ hintUsed: true, attemptNumber: 2, correct: true })
    expect(data.wordProgress[data.words[0].id].sentence - before).toBeCloseTo(0.7 * 0.6 * 0.4)
    expect(isAppData(data)).toBe(true)
  })
  it('records bilingual success as prompted and audio/context first success as independent', () => {
    for (const sentence of [0, 2.5, 4]) {
      const source = sentenceFixture(); setSentenceAbility(source, sentence, sentence === 4 ? 3 : 0)
      const data = orderSession(source)
      const question = data.activeSession!.questionPlan[0]
      const result = submitQuestionAnswer(data, question.correctAnswer, { date: '2026-10-08' }).data
      expect(result.activeSession!.answers.at(-1)?.hintUsed).toBe(sentence === 0)
    }
  })
  it('freezes existing questions/scaffolds on save/restore even when patterns and ability change', () => {
    const data = orderSession(sentenceFixture())
    const plan = structuredClone(data.activeSession!.questionPlan)
    const restored = JSON.parse(JSON.stringify(data)) as AppData
    restored.sentencePatterns[0].template = 'This is a ___.'
    restored.wordProgress['demo-cat'].sentence = 4
    expect(beginSession(restored, '2026-10-08')).toBe(restored)
    expect(restored.activeSession!.questionPlan).toEqual(plan)
    delete data.activeSession!.questionPlan[0].sentenceScaffold
    expect(isAppData(data)).toBe(true)
    expect(sentenceSupports(data.activeSession!.questionPlan[0])).toEqual({ chinese: true, audio: true })
  })
  it('merges correct blocks and subtly highlights the actual target plural', () => {
    const data = orderSession(sentenceFixture())
    const question = data.activeSession!.questionPlan[0]
    const html = renderOrder(data, 'correct', question.correctAnswer)
    expect(html).toContain('lesson-natural-sentence')
    expect(html).toContain('lesson-target-highlight">cats.</mark>')
    expect(html).toContain('我喜欢猫。')
  })
  it('reproduces the full isolated withdrawal/error/recovery trace without changing words', () => {
    const result = runSentenceEngineScenario()
    expect(result.wordsPreserved).toBe(true)
    expect(result.steps.map(step => step.scaffold)).toEqual(['bilingual', 'audio', 'context', 'context', 'context'])
    expect(result.steps[3]).toMatchObject({ chinese: true, audio: true })
    expect(result.steps[4].hintUsed).toBe(true)
    expect(isAppData(result.finalData)).toBe(true)
  })
})
