import { describe, expect, it } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import { buildWordQuestion } from './questionFactory'
import { canPracticeWord, policyMastery, resolveLearningPolicy, validLearningPolicy } from './learningPolicy'
import { createWordSkillProgress, learningStage, overallMastery, recordAnswer } from './masteryEngine'
import { wordStars } from './sessionSummary'
import { quickReviewWordIds } from './sessionPlanner'
import { studyAnalytics } from './studyAnalytics'
import { isAppData } from '../../utils/validation'
import { createQuestionPlan } from './questionEngine'
import { spellingExercise } from './difficultyEngine'

describe('single curricular capability policy', () => {
  it('retains ordinary legacy four-skill requirements and original weights', () => {
    const data = createInitialData(), word = data.words[0]
    const policy = resolveLearningPolicy(data, word)
    expect(policy.required).toEqual(['meaning', 'listening', 'spelling', 'sentence'])
    expect(policy.gaps).toEqual([])
    const scores = { meaning: 5, listening: 3, spelling: 2, sentence: 1 }
    expect(policyMastery(scores, word)).toBe(overallMastery(scores))
    expect(policyMastery(scores, word)).toBe(3)
  })
  it.each(['I', 'am', 'a'])('provides a reachable age-appropriate spelling path for %s without granting exemption', english => {
    const data = createInitialData(), word = { ...data.words[0], english, chinese: '合成释义', imageMediaId: undefined }
    data.words[0] = word
    const question = buildWordQuestion(data, word, 'missing-letter', 0)!
    expect(question).toBeDefined()
    expect(question.optionIds).toContain(question.correctAnswer)
    expect(question.prompt).toContain('_')
    expect(resolveLearningPolicy(data, word).required).toContain('spelling')
    expect(resolveLearningPolicy(data, word).availableBySkill.spelling.length).toBeGreaterThan(0)
    if (english.length === 1) {
      data.wordProgress[word.id] = { ...createWordSkillProgress(word.id), spelling: 3 }
      expect(spellingExercise(data, word)).toBe('full-spelling')
    }
  })
  it('keeps full-expression gaps visible and stops futile weak-skill tasks when usable skills are strong', () => {
    const data = createInitialData(), word = data.words[0]
    word.english = 'Good morning friend!'; word.chinese = '早上好，朋友'; word.textbook = { page: 1, core: true, kind: 'expression', hint: '合成练习' }
    word.example = 'Good morning friend!'; word.exampleSource = 'manual'
    const policy = resolveLearningPolicy(data, word)
    expect(policy.required).toHaveLength(4)
    expect(policy.states.spelling).toBe('content-gap')
    const progress = { ...createWordSkillProgress(word.id), meaning: 5, listening: 5, sentence: 5, spelling: 0,
      overallMastery: 4, successfulDays: ['2026-10-01', '2026-10-03', '2026-10-05'], firstSeenAt: '2026-10-01', nextReviewAt: '2026-10-19' }
    data.wordProgress[word.id] = progress
    expect(learningStage(progress, '2026-10-19', word, policy.gaps)).not.toBe('mastered')
    expect(wordStars(data, word.id, '2026-10-19')).toBeLessThan(5)
    expect(canPracticeWord(data, word)).toBe(false)
    expect(quickReviewWordIds(data, '2026-10-19', [word])).not.toContain(word.id)
    expect(studyAnalytics(data, '2026-10-19').weakWordIds).toContain(word.id)
    expect(studyAnalytics(data, '2026-10-19').masteredWordIds).not.toContain(word.id)
  })
  it('requires explicit reasons; normalizes display only, never fills exempt scores or grants legacy-only mastery', () => {
    const data = createInitialData(), word = data.words[0]
    word.learningPolicy = { requiredSkills: ['meaning', 'listening', 'sentence'], exemptions: { spelling: '本合成课程仅要求听懂及运用，暂不考独立拼写' }, rationale: '合成课程已确认教学目标', confirmedAt: '2026-10-19T00:00:00Z' }
    expect(validLearningPolicy({ ...word.learningPolicy, exemptions: {} })).toBe(false)
    const progress = { ...createWordSkillProgress(word.id), meaning: 5, listening: 5, sentence: 5, spelling: 0,
      overallMastery: 4, successfulDays: ['2026-10-01', '2026-10-03', '2026-10-05'], firstSeenAt: '2026-10-01' }
    data.wordProgress[word.id] = progress
    expect(policyMastery(progress, word)).toBe(5)
    expect(progress.overallMastery).toBe(4)
    expect(learningStage(progress, '2026-10-19', word)).not.toBe('mastered')
    progress.testedSkills = ['meaning', 'listening', 'sentence']
    progress.stage = learningStage(progress, '2026-10-19', word)
    expect(progress.stage).toBe('mastered')
    expect(wordStars(data, word.id, '2026-10-19')).toBe(5)
    expect(isAppData(data)).toBe(true)
    expect(progress.spelling).toBe(0)
    const updated = recordAnswer(progress, { evidenceId: 'excluded-spell', wordId: word.id, word, policy: resolveLearningPolicy(data, word), question: { id: 'q', type: 'spell' },
      correct: true, attemptNumber: 1, hintUsed: false, date: '2026-10-19', answeredAt: '2026-10-19T10:00:00Z' })
    expect(updated.spelling).toBe(0)
    expect(updated.successfulDays).toEqual(progress.successfulDays)
  })
  it('distinguishes missing images from missing required abilities and accepts attested fixed exercise paths', () => {
    const data = createInitialData(), word = data.words[0]
    word.english = 'synthetic'; word.imageMediaId = undefined
    word.example = 'An unusually complex synthetic construction without a valid primary sentence target is retained.'; word.exampleSource = 'manual'
    expect(resolveLearningPolicy(data, word).availableBySkill.meaning).toContain('chinese-word')
    expect(resolveLearningPolicy(data, word).gaps).toContain('sentence')
    data.units[0].textbook = { edition: 'Synthetic', bigQuestion: '练习简单表达', letters: [], dialogues: [], expansions: [], exercises: [{
      id: 'fixed-synthetic', section: 'communication', kind: 'choice', skill: 'sentence', wordId: word.id, knowledgeId: 'synthetic-goal', source: 'practice',
      prompt: '选择合成练习的表达', options: ['I see it.', 'I run.'], answer: 'I see it.', explanation: '合成练习说明',
    }] }
    expect(resolveLearningPolicy(data, word).gaps).not.toContain('sentence')
    const plan = createQuestionPlan(data, word.unitId, [word.id, data.words[1].id], [], '2026-10-19')
    expect(plan.questions.some(question => question.textbook?.exerciseId === 'fixed-synthetic')).toBe(true)
  })
})
