import { completedAudio, submitHeardAnswer as submitQuestionAnswer } from './heardAudioFixture'
import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import { createWordSkillProgress, overallMastery } from '../services/learningEngine/masteryEngine'
import { resolveSentence, sentenceSupports } from '../services/learningEngine/sentenceEngine'
import { buildWordQuestion } from '../services/learningEngine/questionFactory'
import { advanceLearn, beginSession, retryQuestion } from '../services/sessionService'

export function sentenceFixture(): AppData {
  const data = createInitialData()
  data.words.forEach(word => { word.exampleSource = 'auto'; word.example = ''; word.exampleChinese = '' })
  data.sentencePatterns[0].template = 'I like ___.'
  data.sentencePatterns[0].chinese = '我喜欢___。'
  data.sentencePatterns[0].examples = []
  return data
}

export function setSentenceAbility(data: AppData, sentence: number, days = 0) {
  const word = data.words[0]
  const progress = { ...createWordSkillProgress(word.id), sentence }
  progress.overallMastery = overallMastery(progress)
  data.wordProgress[word.id] = progress
  const original = beginSession(data, '2026-10-01').activeSession!
  const question = buildWordQuestion(data, word, 'sentence-order', 0)!
  for (let index = 0; index < days; index++) {
    const date = `2026-10-0${index + 1}`
    data.sessionHistory.push({ ...structuredClone(original), id: `sentence-history:${index}`, date, status: 'completed', stage: 'completed',
      questionPlan: [question], currentQuestionIndex: 1, correctCount: 1, answers: [{ questionId: question.id, wordId: word.id,
        audioEvidence: completedAudio(question.id, question.audioText, `sentence-history:${index}`), evidenceStatus: 'verified', questionType: question.type, skill: 'sentence', attemptNumber: 1, hintUsed: false, answeredAt: `${date}T12:00:00`,
        correct: true, answer: question.correctAnswer, evidenceId: `sentence-history:${index}`, evidenceSource: 'recorded' }] })
  }
}

export function orderSession(data: AppData) {
  let next = beginSession(data, '2026-10-08')
  while (next.activeSession!.stage === 'learn') next = advanceLearn(next, '2026-10-08')
  const question = buildWordQuestion(next, next.words[0], 'sentence-order', 0)!
  next.activeSession!.questionPlan = [question]
  next.activeSession!.currentQuestionIndex = 0
  next.activeSession!.currentQuestionId = question.id
  next.activeSession!.stage = 'sentence'
  return next
}

/** Isolated deterministic trace; never touches the user's storage. */
export function runSentenceEngineScenario() {
  const data = sentenceFixture()
  const originalWords = structuredClone(data.words)
  const steps: Array<{ event: string; scaffold: string; chinese: boolean; audio: boolean; sentence: string; hintUsed?: boolean }> = []
  for (const [event, skill, days] of [['初学', 0, 0], ['逐渐熟练', 2.5, 0], ['三天独立正确', 4, 3]] as const) {
    const state = structuredClone(data)
    setSentenceAbility(state, skill, days)
    const question = buildWordQuestion(state, state.words[0], 'sentence-order', 0)!
    steps.push({ event, scaffold: question.sentenceScaffold!, ...sentenceSupports(question), sentence: question.audioText! })
  }
  setSentenceAbility(data, 4, 3)
  let active = orderSession(data)
  const question = active.activeSession!.questionPlan[0]
  const wrong = JSON.stringify([...JSON.parse(question.correctAnswer) as string[]].reverse())
  active = submitQuestionAnswer(active, wrong, { date: '2026-10-08' }).data
  steps.push({ event: '首次错误恢复中文和语音', scaffold: question.sentenceScaffold!, ...sentenceSupports(active.activeSession!.questionPlan[0], 'retry'), sentence: question.audioText! })
  active = retryQuestion(JSON.parse(JSON.stringify(active)) as AppData)
  active = submitQuestionAnswer(active, question.correctAnswer, { date: '2026-10-08' }).data
  steps.push({ event: '恢复后正确，记录提示证据', scaffold: question.sentenceScaffold!, ...sentenceSupports(active.activeSession!.questionPlan[0], 'correct'), sentence: question.audioText!, hintUsed: active.activeSession!.answers.at(-1)!.hintUsed })
  return { sentence: resolveSentence(data, data.words[0]), steps, wordsPreserved: JSON.stringify(data.words) === JSON.stringify(originalWords), finalData: active }
}
