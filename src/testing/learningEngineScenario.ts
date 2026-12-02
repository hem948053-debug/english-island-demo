import { completedAudio } from './heardAudioFixture'
import type { QuestionType } from '../types/learning'
import type { WordSkillProgress } from '../types/progress'
import { introduceWord, recordAnswer } from '../services/learningEngine/masteryEngine'

export interface SimulationAnswer {
  type: QuestionType
  correct?: boolean
  attemptNumber?: number
  hintUsed?: boolean
}

export interface SimulationStep {
  word: string
  date: string
  event: string
  evidence: SimulationAnswer[]
  meaning: number
  listening: number
  spelling: number
  sentence: number
  overallMastery: number
  stage: WordSkillProgress['stage']
  nextReviewAt?: string
  successfulDays: string[]
}

/** Deterministic engine evidence only; does not create sessions or touch persisted user data. */
export function runLearningEngineScenario() {
  const steps: SimulationStep[] = []
  const progress: Record<string, WordSkillProgress> = {}
  let serial = 0
  function step(word: string, date: string, event: string, evidence: SimulationAnswer[] = []) {
    let current = introduceWord(progress[word], word, date)
    for (const answer of evidence) {
      const id = `simulation:${word}:${++serial}`
      current = recordAnswer(current, { audioEvidence: completedAudio(id), evidenceId: id, wordId: word, question: { id, type: answer.type },
        correct: answer.correct ?? true, attemptNumber: answer.attemptNumber ?? 1, hintUsed: answer.hintUsed ?? false,
        date, answeredAt: `${date}T04:00:00.000Z` })
    }
    // Each step also crosses a save/reload boundary, exercising durable caps and evidence IDs.
    progress[word] = JSON.parse(JSON.stringify(current)) as WordSkillProgress
    steps.push({ word, date, event, evidence, meaning: current.meaning, listening: current.listening,
      spelling: current.spelling, sentence: current.sentence, overallMastery: current.overallMastery,
      stage: current.stage, nextReviewAt: current.nextReviewAt, successfulDays: [...current.successfulDays] })
  }
  const completeReview: SimulationAnswer[] = ['chinese-word', 'listen-word', 'missing-letter', 'sentence-order'].map(type => ({ type: type as QuestionType }))
  const repeated = (type: QuestionType) => Array.from({ length: 10 }, () => ({ type }))

  step('rabbit', '2026-10-07', 'Day 1：新词卡接触，不加能力分')
  step('rabbit', '2026-10-07', '看图选词首次正确', [{ type: 'image-word' }])
  step('rabbit', '2026-10-07', '听音选图首次错误', [{ type: 'listen-image', correct: false }])
  step('rabbit', '2026-10-07', '缺字拼写首次错误', [{ type: 'missing-letter', correct: false }])
  step('rabbit', '2026-10-07', '同日第二课：听音选词首次正确', [{ type: 'listen-word' }])
  step('rabbit', '2026-10-08', 'Day 2：看图、听音、缺字、句子填空均首次正确',
    ['image-word', 'listen-word', 'missing-letter', 'sentence-fill'].map(type => ({ type: type as QuestionType })))
  step('rabbit', '2026-10-10', 'Day 4：第二次跨日复习，中文回忆、听音、缺字、句序正确', completeReview)
  step('rabbit', '2026-10-11', '第三次跨日复习：四类证据正确，仍有能力短板', completeReview)
  step('rabbit', '2026-10-13', '第四次跨日复习：开始可回忆', completeReview)
  step('rabbit', '2026-10-16', '第五次跨日复习：整体提升，尚未稳定掌握', completeReview)
  step('rabbit', '2026-10-19', '第六次跨日复习：四维无明显短板，达到 mastered', completeReview)
  step('rabbit', '2026-10-26', '第七次跨日复习：稳定正确，复习间隔延至14天', completeReview)

  step('cat', '2026-10-07', 'Day 1：看图连续正确10次，meaning封顶1.5', repeated('image-word'))
  step('cat', '2026-10-08', 'Day 2：看图连续正确10次，听音选词正确一次', [...repeated('image-word'), { type: 'listen-word' }])
  step('cat', '2026-10-10', 'Day 4：看图强、听辨出错，缺字正确但句子尚无证据',
    [...repeated('image-word'), { type: 'listen-image', correct: false }, { type: 'missing-letter' }])

  step('dog', '2026-10-07', 'Day 1：听音连续正确10次，看图和句子各正确一次',
    [...repeated('listen-word'), { type: 'image-word' }, { type: 'sentence-fill' }])
  step('dog', '2026-10-08', 'Day 2：听辨强化，拼写用提示后正确，只得0.6倍证据',
    [...repeated('listen-word'), { type: 'image-word' }, { type: 'missing-letter', hintUsed: true }, { type: 'sentence-fill' }])
  step('dog', '2026-10-10', 'Day 4：听辨强，完整拼写第二次才正确，只得0.4倍证据',
    [...repeated('listen-word'), { type: 'image-word' }, { type: 'full-spelling', correct: false },
      { type: 'full-spelling', attemptNumber: 2 }, { type: 'sentence-order' }])
  return { steps, progress }
}
