import { submitHeardAnswer as submitQuestionAnswer } from './heardAudioFixture'
import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import { advanceLearn, beginSession, continueQuestion, retryQuestion } from '../services/sessionService'
import { buildWordQuestion, exerciseType, type ExerciseType } from '../services/learningEngine/questionFactory'

/** Isolated evidence/queue trace. It never reads or writes browser storage. */
export function runRetryEngineScenario() {
  const date = '2026-10-08'
  let data = beginSession(createInitialData(), date)
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
  const entries: [string, ExerciseType][] = [['rabbit', 'listen-image'], ['cat', 'image-word'], ['dog', 'listen-word'],
    ['bird', 'image-word'], ['fish', 'listen-image'], ['cat', 'missing-letter'], ['dog', 'sentence-fill'], ['bird', 'sentence-order']]
  data.activeSession!.questionPlan = entries.map(([word, type], index) => buildWordQuestion(data, data.words.find(item => item.english === word)!, type, index, date)!)
  data.activeSession!.currentQuestionId = data.activeSession!.questionPlan[0].id
  data.activeSession!.stage = 'listen'
  const steps: Array<{ event: string; questionNumber: number; word: string; exercise: string; feedback: string;
    queue: Array<{ generation: number; exercise: string; questionNumber: number; outcome: string }>;
    rabbitProgress: AppData['wordProgress'][string] }> = []
  function current() { return data.activeSession!.questionPlan[data.activeSession!.currentQuestionIndex] }
  function capture(event: string) {
    // Save/restore between actions verifies queue indices and attempted evidence remain durable.
    data = JSON.parse(JSON.stringify(data)) as AppData
    const session = data.activeSession!
    const question = current()
    steps.push({ event, questionNumber: session.currentQuestionIndex + 1, word: data.words.find(item => item.id === question.wordId)!.english,
      exercise: exerciseType(question), feedback: session.questionFeedback ?? 'none',
      queue: (session.retryQueue ?? []).map(item => ({ generation: item.generation ?? 1,
        exercise: exerciseType(session.questionPlan[item.scheduledIndex]), questionNumber: item.scheduledIndex + 1, outcome: item.outcome ?? (item.completed ? 'completed' : 'pending') })),
      rabbitProgress: structuredClone(data.wordProgress['demo-rabbit']) })
  }
  function wrong() { data = submitQuestionAnswer(data, current().optionIds!.find(item => item !== current().correctAnswer)!, { date }).data }
  function answerIntervening(event: string) {
    data = submitQuestionAnswer(data, current().correctAnswer, { date }).data
    data = continueQuestion(data); capture(event)
  }
  capture('听音选图开始')
  wrong(); capture('首次错误：提示，不揭示答案')
  data = retryQuestion(data); wrong(); capture('第二次错误：教学反馈，安排第1次强化')
  data = continueQuestion(data)
  answerIntervening('完成间隔题1：cat')
  answerIntervening('完成间隔题2：dog；rabbit以看图选词重新出现')
  wrong(); capture('强化题首次错误：仍可重选')
  data = retryQuestion(data); wrong(); capture('强化题再次错误：安排第2次强化')
  data = continueQuestion(data)
  answerIntervening('完成间隔题1：bird')
  answerIntervening('完成间隔题2：fish；rabbit以中文回忆重新出现')
  data = submitQuestionAnswer(data, current().correctAnswer, { date }).data
  capture('中文回忆正确：第二次强化完成，保留次日复习')
  return { date, steps, finalData: data }
}
