import { submitHeardAnswer as submitQuestionAnswer } from './heardAudioFixture'
import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import { createWordSkillProgress, learningStage, overallMastery } from '../services/learningEngine/masteryEngine'
import { planSession } from '../services/learningEngine/sessionPlanner'
import { exerciseType } from '../services/learningEngine/questionFactory'
import { advanceLearn, beginSession, claimReward, continueQuestion, retryQuestion } from '../services/sessionService'

export const plannerDate = '2026-10-08'
export function markPlannerWord(data: AppData, id: string, strength = 3, due = '2026-10-15') {
  const progress = { ...createWordSkillProgress(id), meaning: strength, listening: strength, spelling: strength, sentence: strength,
    firstSeenAt: '2026-10-01', firstLearnedAt: '2026-10-01', nextReviewAt: due }
  progress.overallMastery = overallMastery(progress)
  progress.stage = learningStage(progress, plannerDate)
  data.wordProgress[id] = progress
}

/** Separate Animals and School fixtures; never changes the real textbook. */
export function sessionPlannerFixture(): AppData {
  const data = createInitialData()
  for (const [english, chinese] of [['panda', '熊猫'], ['monkey', '猴子'], ['tiger', '老虎'], ['elephant', '大象'], ['duck', '鸭子'],
    ['bear', '熊'], ['lion', '狮子'], ['frog', '青蛙'], ['horse', '马'], ['mouse', '老鼠']]) {
    const word = { ...data.words[0], id: `planner-${english}`, english, chinese, wordType: 'animal' as const,
      phonetic: undefined, example: '', exampleChinese: '', exampleSource: 'auto' as const, order: data.units[0].wordIds.length }
    data.words.push(word); data.units[0].wordIds.push(word.id)
  }
  const school = { ...structuredClone(data.units[0]), id: 'planner-school', title: 'Unit 1 School', theme: 'school' as const,
    wordIds: [] as string[], sentencePatternIds: [], order: 0, learningObjectives: ['听懂学习用品', '练习拼写'] }
  data.units[0].title = 'Unit 2 Animals'; data.units[0].order = 1
  data.units.push(school)
  data.courses[0].unitIds = [school.id, data.units[0].id]
  for (const [english, chinese] of [['pen', '钢笔'], ['book', '书'], ['pencil', '铅笔'], ['ruler', '尺子'], ['desk', '书桌']]) {
    const word = { ...data.words[0], id: `planner-${english}`, english, chinese, wordType: 'school' as const, unitId: school.id,
      phonetic: undefined, example: '', exampleChinese: '', exampleSource: 'auto' as const, order: school.wordIds.length }
    data.words.push(word); school.wordIds.push(word.id)
    markPlannerWord(data, word.id, 3, plannerDate)
  }
  data.userProgress.completedLessonIds = [`${school.id}:lesson:1`]
  data.userProgress.completedUnitIds = [school.id]
  return data
}

export function finishPlannerSession(input: AppData, failRabbitListening = false, date = plannerDate): AppData {
  let data = input
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
  let failed = false
  while (data.activeSession!.stage !== 'reward') {
    const session = data.activeSession!
    const question = session.questionPlan[session.currentQuestionIndex]
    if (failRabbitListening && !failed && question.wordId === 'demo-rabbit' && exerciseType(question).startsWith('listen')) {
      const wrong = question.optionIds!.find(option => option !== question.correctAnswer)!
      data = submitQuestionAnswer(data, wrong, { date }).data
      data = retryQuestion(data)
      data = submitQuestionAnswer(data, wrong, { date }).data
      failed = true
    } else data = submitQuestionAnswer(data, question.correctAnswer, { date }).data
    data = continueQuestion(data)
  }
  return claimReward(data, date)
}

export function runSessionPlannerScenario() {
  let data = sessionPlannerFixture()
  const textbook = structuredClone({ courses: data.courses, units: data.units, words: data.words, patterns: data.sentencePatterns })
  const steps: Array<{ event: string; type: string; newWords: string[]; reviewWords: string[]; questions: number; coins: number; egg: number }> = []
  const names = (ids: string[]) => ids.map(id => data.words.find(word => word.id === id)!.english)
  const capture = (event: string) => {
    const session = data.activeSession!
    steps.push({ event, type: session.type, newWords: names(session.newWordIds), reviewWords: names(session.reviewWordIds),
      questions: session.questionPlan.length, coins: data.userProgress.coins, egg: data.petState.egg.progress })
  }
  data = beginSession(data, plannerDate); capture('第一次：5新词＋3到期旧词')
  data = finishPlannerSession(data, true)
  data = JSON.parse(JSON.stringify(data)) as AppData
  data = beginSession(data, plannerDate); capture('第二次：下一组5词＋上一课3个薄弱词，rabbit优先')
  data = finishPlannerSession(data)
  data = beginSession(data, plannerDate); capture('第三次默认快速复习，今天错词优先')
  data = finishPlannerSession(data)
  const explicitNewStillAvailable = !!planSession(data, plannerDate, { type: 'lesson' })?.newWordIds.length
  data = beginSession(data, plannerDate, { type: 'lesson' }); capture('主动第四次：仍允许下一组5新词')
  data = finishPlannerSession(data)
  const lessonProgress = structuredClone({ lessons: data.userProgress.completedLessonIds, units: data.userProgress.completedUnitIds, activeUnit: data.userProgress.activeUnitId })
  data = beginSession(data, plannerDate, { type: 'practice', unitId: 'planner-school' }); capture('自由练习：只练所选School，正常能力证据')
  data = finishPlannerSession(data)
  data = beginSession(data, plannerDate, { type: 'unit-review', unitId: 'demo-animals' }); capture('单元复习：只练Animals，薄弱词＋轮换覆盖')
  data = finishPlannerSession(data)
  return { date: plannerDate, steps, explicitNewStillAvailable,
    textbookPreserved: JSON.stringify(textbook) === JSON.stringify({ courses: data.courses, units: data.units, words: data.words, patterns: data.sentencePatterns }),
    practiceProgressPreserved: JSON.stringify(lessonProgress) === JSON.stringify({ lessons: data.userProgress.completedLessonIds, units: data.userProgress.completedUnitIds, activeUnit: data.userProgress.activeUnitId }),
    nextDayReview: planSession(data, '2026-10-09', { type: 'review' }), finalData: data }
}
