import { completedAudio } from '../../testing/heardAudioFixture'
import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import type { QuestionType } from '../../types/learning'
import type { WordSkillProgress } from '../../types/progress'
import { isAppData } from '../../utils/validation'
import { advanceLearn, beginSession, continueQuestion, retryQuestion } from '../sessionService'
import { addLocalDays } from '../dateService'
import { createWordSkillProgress, introduceWord, learningStage, overallMastery, recordAnswer, type AnswerEvidence } from './masteryEngine'
import { nextReviewDate, reviewCandidates, reviewInterval } from './reviewScheduler'
import { SKILLS } from './skillEvidence'

const date = '2026-10-07'
let serial = 0
function evidence(wordId: string, type: QuestionType, correct = true, overrides: Partial<AnswerEvidence> = {}): AnswerEvidence {
  const id = `test:${++serial}`
  const item = { evidenceId: id, wordId, question: { id, type }, correct, attemptNumber: 1, hintUsed: false, date, answeredAt: `${date}T09:00:00.000Z`, ...overrides }
  return { ...item, audioEvidence: completedAudio(item.question.id) }
}
function skilled(wordId: string, amount: number) {
  return { ...createWordSkillProgress(wordId), meaning: amount, listening: amount, spelling: amount, sentence: amount, overallMastery: amount }
}

describe('four-dimensional MasteryEngine', () => {
  it('introduces a word without awarding evidence for just seeing a card', () => {
    const progress = introduceWord(undefined, 'rabbit', date)
    expect(progress.firstSeenAt).toBe(date)
    expect(progress.overallMastery).toBe(0)
    expect(progress.stage).toBe('introduced')
    expect(progress.nextReviewAt).toBe('2026-10-08')
  })

  it('updates cat meaning and listening independently and uses weighted overall mastery', () => {
    let progress = recordAnswer(undefined, evidence('cat', 'image-word'))
    expect([progress.meaning, progress.listening, progress.spelling, progress.sentence, progress.overallMastery]).toEqual([0.45, 0, 0, 0, 0.135])
    progress = recordAnswer(progress, evidence('cat', 'listen-word'))
    expect([progress.meaning, progress.listening, progress.overallMastery]).toEqual([0.45, 0.65, 0.33])
    expect(overallMastery({ meaning: 5, listening: 5, spelling: 0, sentence: 0 })).toBe(3)
  })

  it('lowers only cat spelling on first/second mistakes and marks tomorrow for review', () => {
    let progress = skilled('cat', 2)
    progress = recordAnswer(progress, evidence('cat', 'missing-letter', false))
    expect(progress.spelling).toBe(1.8)
    expect(progress.meaning).toBe(2)
    progress = recordAnswer(progress, evidence('cat', 'missing-letter', false, { attemptNumber: 2 }))
    expect(progress.spelling).toBe(1.45)
    expect(progress.nextReviewAt).toBe('2026-10-08')
    expect(progress.recentErrors.map(error => error.skill)).toEqual(['spelling', 'spelling'])
  })

  it('distinguishes assisted and second-attempt success, including both reductions together', () => {
    expect(recordAnswer(undefined, evidence('rabbit', 'listen-word', true, { hintUsed: true })).listening).toBe(0.39)
    expect(recordAnswer(undefined, evidence('rabbit', 'listen-word', true, { attemptNumber: 2 })).listening).toBe(0.26)
    expect(recordAnswer(undefined, evidence('rabbit', 'listen-word', true, { attemptNumber: 2, hintUsed: true })).listening).toBe(0.156)
    expect(recordAnswer(undefined, evidence('rabbit', 'listen-word', true, { hintUsed: true })).successfulDays).toEqual([])
  })

  it('does not penalize dog for a slow but correct answer', () => {
    const fast = recordAnswer(undefined, evidence('dog', 'full-spelling', true, { responseTimeMs: 300 }))
    const slow = recordAnswer(undefined, evidence('dog', 'full-spelling', true, { responseTimeMs: 60000 }))
    expect(slow.spelling).toBe(fast.spelling)
  })

  it('rejects invalid evidence before changing skills or daily budgets', () => {
    const progress = skilled('dog', 2)
    const before = structuredClone(progress)
    for (const overrides of [{ date: '2026-02-30' }, { responseTimeMs: -1 }, { responseTimeMs: NaN },
      { evidenceId: '' }, { answeredAt: 'invalid' }, { attemptNumber: 0 }]) {
      expect(() => recordAnswer(progress, evidence('dog', 'image-word', true, overrides))).toThrow()
    }
    expect(progress).toEqual(before)
  })

  it('limits each skill independently and never lets ten same-day correct answers grant five stars', () => {
    let progress = createWordSkillProgress('rabbit')
    for (let index = 0; index < 10; index++) for (const type of ['image-word', 'listen-word', 'full-spelling', 'sentence-order'] as const) progress = recordAnswer(progress, evidence('rabbit', type))
    expect(SKILLS.map(skill => progress[skill])).toEqual([1.5, 1.5, 1.5, 1.5])
    expect(progress.successfulDays).toEqual([date])
    expect(progress.stage).not.toBe('mastered')
    expect(progress.mastery).toBeLessThan(4)
  })

  it('does not reopen daily gain after a loss; prevents excessive losses and score underflow', () => {
    let progress = createWordSkillProgress('rabbit')
    for (let index = 0; index < 5; index++) progress = recordAnswer(progress, evidence('rabbit', 'full-spelling'))
    for (let index = 0; index < 10; index++) progress = recordAnswer(progress, evidence('rabbit', 'full-spelling', false, { attemptNumber: 2 }))
    expect(progress.spelling).toBe(0.5)
    for (let index = 0; index < 10; index++) progress = recordAnswer(progress, evidence('rabbit', 'full-spelling'))
    expect(progress.spelling).toBe(0.5)
    expect(progress.dailySkillEvidence[date].gain.spelling).toBe(1.5)
    expect(progress.dailySkillEvidence[date].loss.spelling).toBe(1)
    expect(recordAnswer(undefined, evidence('cat', 'full-spelling', false)).spelling).toBe(0)
  })

  it('resets daily budgets across dates and requires three successful dates without a shortfall', () => {
    let progress = createWordSkillProgress('rabbit')
    for (let day = 0; day < 3; day++) {
      const currentDate = addLocalDays(date, day)
      for (let index = 0; index < 10; index++) for (const type of ['image-word', 'listen-word', 'full-spelling', 'sentence-order'] as const) progress = recordAnswer(progress, evidence('rabbit', type, true, { date: currentDate }))
      if (day < 2) expect(progress.stage).not.toBe('mastered')
    }
    expect(progress.successfulDays).toHaveLength(3)
    expect(SKILLS.map(skill => progress[skill])).toEqual([4.5, 4.5, 4.5, 4.5])
    expect(progress.stage).toBe('mastered')
    expect(progress.mastery).toBe(5)
    const shortfall = { ...progress, spelling: 0, overallMastery: 3.6 }
    expect(learningStage(shortfall, '2026-10-09')).not.toBe('mastered')
  })

  it('withdraws the day of stability and demotes a mastered word after a key error', () => {
    let progress: WordSkillProgress = { ...skilled('rabbit', 4.5), stage: 'mastered', successfulDays: ['2026-10-01', '2026-10-03', '2026-10-05'] }
    progress = recordAnswer(progress, evidence('rabbit', 'listen-image'))
    expect(progress.successfulDays).toContain(date)
    progress = recordAnswer(progress, evidence('rabbit', 'listen-image', false))
    expect(progress.successfulDays).not.toContain(date)
    expect(progress.stage).toBe('producing')
    expect(progress.nextReviewAt).toBe('2026-10-08')
    progress = recordAnswer(progress, evidence('rabbit', 'listen-image'))
    expect(progress.stage).not.toBe('mastered')
  })

  it('is idempotent across serialization and persisted daily budgets', () => {
    const item = evidence('dog', 'image-word')
    const first = recordAnswer(undefined, item)
    const restored = JSON.parse(JSON.stringify(first)) as WordSkillProgress
    expect(recordAnswer(restored, item)).toBe(restored)
    expect(restored.meaning).toBe(0.45)
    const data = createInitialData()
    data.wordProgress['demo-dog'] = { ...restored, wordId: 'demo-dog' }
    expect(isAppData(data)).toBe(true)
  })

  it('maps sentence listening to listening plus sentence and recognizes existing adventure variants', () => {
    let progress = recordAnswer(undefined, evidence('cat', 'sentence', true, { question: { id: 'sentence', type: 'sentence', variant: 'listen' } }))
    expect([progress.listening, progress.sentence, progress.meaning]).toEqual([0.55, 0.35, 0])
    progress = recordAnswer(progress, evidence('cat', 'adventure', true, { question: { id: 'adventure', type: 'adventure', variant: 'blank' } }))
    expect(progress.spelling).toBe(0.65)
  })

  it('records first wrong and corrected attempts in existing sessions with reduced credit and time metadata', () => {
    let data = beginSession(createInitialData(), date)
    while (data.activeSession!.stage === 'learn') data = advanceLearn(data, date)
    const question = data.activeSession!.questionPlan[0]
    const wrong = question.optionIds!.find(value => value !== question.correctAnswer)!
    data = submitQuestionAnswer(data, wrong, { responseTimeMs: 20000, date }).data
    expect(data.activeSession!.wrongCount).toBe(0)
    expect(data.wordProgress[question.wordId!].wrongCount).toBe(1)
    expect(data.activeSession!.answers[0].responseTimeMs).toBe(20000)
    data = retryQuestion(data)
    data = submitQuestionAnswer(data, question.correctAnswer, { date }).data
    expect(data.wordProgress[question.wordId!].meaning).toBe(0.18)
    expect(data.activeSession!.answers.map(answer => answer.attemptNumber)).toEqual([1, 2])
    expect(data.wordProgress[question.wordId!].successfulDays).toEqual([])
    data = continueQuestion(data)
    expect(isAppData(data)).toBe(true)
  })

  it('uses the actual local answer day when restoring a session started before midnight', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-10-07T23:59:00'))
      let data = beginSession(createInitialData(), date)
      while (data.activeSession!.stage === 'learn') data = advanceLearn(data)
      const first = data.activeSession!.questionPlan[0]
      data = submitQuestionAnswer(data, first.correctAnswer).data
      data = continueQuestion(data)
      data = JSON.parse(JSON.stringify(data)) as typeof data
      vi.setSystemTime(new Date('2026-10-08T00:01:00'))
      const second = data.activeSession!.questionPlan[1]
      const wrong = second.optionIds!.find(value => value !== second.correctAnswer)!
      data = submitQuestionAnswer(data, wrong).data
      expect(data.activeSession!.date).toBe(date)
      expect(data.wordProgress[second.wordId!].lastWrongAt).toBe('2026-10-08')
      expect(data.wordProgress[second.wordId!].nextReviewAt).toBe('2026-10-09')
      expect(data.wordProgress[second.wordId!].dailySkillEvidence['2026-10-08']).toBeDefined()
      expect(reviewCandidates(data, '2026-10-08', 'demo-course', 'same-day').map(item => item.wordId)).toContain(second.wordId)
    } finally { vi.useRealTimers() }
  })
})

describe('ReviewScheduler', () => {
  it('implements the 1/2/3/7/14 day ranges including boundaries and month/year rollovers', () => {
    expect([0, 1.5, 1.5001, 2.5, 2.5001, 3.5, 3.5001, 4.2, 4.2001, 5].map(reviewInterval)).toEqual([1, 1, 2, 2, 3, 3, 7, 7, 14, 14])
    expect([1, 2, 3, 7, 14].map(days => addLocalDays('2026-12-31', days))).toEqual(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-07', '2027-01-14'])
  })

  it('uses weighted mastery intervals but schedules an unlearned skill and every key mistake no later than tomorrow', () => {
    for (const [amount, nextDate] of [[1, '2026-10-08'], [2, '2026-10-09'], [3, '2026-10-10'], [4, '2026-10-14'], [4.5, '2026-10-21']] as const) expect(nextReviewDate(skilled('cat', amount), date)).toBe(nextDate)
    expect(nextReviewDate({ ...skilled('cat', 5), spelling: 0, overallMastery: 4 }, date)).toBe('2026-10-08')
    expect(nextReviewDate({ ...skilled('cat', 5), lastWrongAt: date }, date)).toBe('2026-10-08')
  })

  it('combines rabbit same-day weaknesses and due cat review, excluding unlearned and other-course words', () => {
    const data = createInitialData()
    data.wordProgress['demo-rabbit'] = recordAnswer(undefined, evidence('demo-rabbit', 'listen-word', false))
    data.wordProgress['demo-cat'] = { ...introduceWord(undefined, 'demo-cat', '2026-10-01'), nextReviewAt: date }
    data.wordProgress['demo-dog'] = skilled('demo-dog', 4)
    const result = reviewCandidates(data, date, 'demo-course')
    expect(result.map(item => item.wordId)).toEqual(['demo-rabbit', 'demo-cat'])
    expect(result[0].weakSkills).toContain('listening')
    expect(reviewCandidates(data, date, 'demo-course', 'due').map(item => item.wordId)).toEqual(['demo-cat'])
    expect(reviewCandidates(data, date, 'missing-course')).toEqual([])
  })

  it('also offers a just-introduced weak dog later today without pretending it is due tomorrow already', () => {
    const data = createInitialData()
    data.wordProgress['demo-dog'] = introduceWord(undefined, 'demo-dog', date)
    expect(reviewCandidates(data, date, 'demo-course', 'same-day')[0]).toMatchObject({ wordId: 'demo-dog', reason: 'same-day-weak' })
    expect(reviewCandidates(data, date, 'demo-course', 'due')).toEqual([])
    expect(reviewCandidates(data, '2026-10-08', 'demo-course', 'due')[0].wordId).toBe('demo-dog')
  })
})
