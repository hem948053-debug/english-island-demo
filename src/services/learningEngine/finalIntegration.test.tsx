import { submitHeardAnswer as submitQuestionAnswer } from '../../testing/heardAudioFixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createInitialData } from '../../data/demoCourse'
import { sessionPlannerFixture, markPlannerWord, finishPlannerSession, plannerDate as date } from '../../testing/sessionPlannerScenario'
import { isAppData } from '../../utils/validation'
import { beginSession } from '../sessionService'
import { beginVerifiedSession } from '../verifiedSessionService'
import { canSubmitQuestionAnswer } from '../questionService'
import { AnswerCard } from '../../components/learning/AnswerCard'
import { contentIssues, lessonContentBlockers, acknowledgeThemeWarnings } from './contentValidator'
import { learningRecommendation, shouldSuggestRest } from './recommendationEngine'
import { sessionSkillGains, sessionSummary, wordStars } from './sessionSummary'
import { spellingExercise } from './difficultyEngine'
import { introduceWord } from './masteryEngine'
import { buildWordQuestion, exerciseType } from './questionFactory'
import { createQuestionPlan } from './questionEngine'

const noOp = () => {}
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${date}T12:00:00`)) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('RecommendationEngine', () => {
  it('suggests rest after three nearby sessions and keeps explicit new learning available', () => {
    const data = sessionPlannerFixture()
    const template = finishPlannerSession(beginSession(createInitialData(), date)).sessionHistory[0]
    data.sessionHistory = [0, 1, 2].map(index => ({ ...structuredClone(template), id: `rest-${index}`, startedAt: new Date(`${date}T11:${31 + index * 10}:00`).toISOString(), completedAt: new Date(`${date}T11:${39 + index * 10}:00`).toISOString() }))
    expect(shouldSuggestRest(data, date)).toBe(true)
    const recommendation = learningRecommendation(data, date)
    expect(recommendation.restSuggested).toBe(true)
    expect(recommendation.alternatives.some(item => item.kind === 'continue-new')).toBe(true)
    data.sessionHistory[0].completedAt = new Date(`${date}T11:19:00`).toISOString()
    expect(shouldSuggestRest(data, date)).toBe(false)
  })
  it('suggests rest at 30 recorded minutes without interrupting a saved active session', () => {
    const data = createInitialData()
    data.dailyStats[date] = { date, sessionsCompleted: 1, newWordsLearned: 5, reviewWordsCompleted: 0, questionsCompleted: 10, studyMinutes: 30 }
    expect(shouldSuggestRest(data, date)).toBe(true)
    const active = beginSession(data, date)
    expect(learningRecommendation(active, date).restSuggested).toBe(false)
    expect(active.activeSession).toBeDefined()
  })
  it('suggests a new lesson under budget and keeps alternative practice available', () => {
    const data = sessionPlannerFixture()
    data.units[1].wordIds.forEach(id => markPlannerWord(data, id, 3))
    const before = structuredClone(data)
    const result = learningRecommendation(data, date)
    expect(result.primary?.kind).toBe('continue-new')
    expect(result.alternatives.map(item => item.kind)).toContain('free-practice')
    expect(data).toEqual(before)
  })
  it('prioritizes many due words without blocking explicit new content', () => {
    const result = learningRecommendation(sessionPlannerFixture(), date)
    expect(result.primary?.kind).toBe('review-due')
    expect(result.alternatives.some(item => item.kind === 'continue-new')).toBe(true)
  })
  it('prioritizes today errors and the 10-word soft limit', () => {
    const data = sessionPlannerFixture()
    markPlannerWord(data, 'demo-rabbit', 1); data.wordProgress['demo-rabbit'].lastWrongAt = date
    expect(learningRecommendation(data, date).primary?.kind).toBe('review-weak')
    data.wordProgress['demo-rabbit'].lastWrongAt = undefined
    data.units[1].wordIds.forEach(id => markPlannerWord(data, id, 3))
    data.dailyStats[date] = { date, sessionsCompleted: 2, newWordsLearned: 10, reviewWordsCompleted: 0, questionsCompleted: 0, studyMinutes: 0 }
    expect(learningRecommendation(data, date).primary?.kind).toBe('review-weak')
  })
  it('offers the completed Unit challenge once, then moves to practice when everything is strong', () => {
    let data = finishPlannerSession(beginSession(createInitialData(), date))
    for (const word of data.words) markPlannerWord(data, word.id, 4)
    expect(learningRecommendation(data, date).primary?.kind).toBe('unit-review')
    data = finishPlannerSession(beginSession(data, date, { type: 'unit-review' }))
    for (const word of data.words) markPlannerWord(data, word.id, 4)
    expect(learningRecommendation(data, date).primary?.kind).toBe('free-practice')
  })
  it('preserves a currently active plan and shows a parent check when new content is unconfirmed', () => {
    const active = beginSession(createInitialData(), date)
    expect(learningRecommendation(active, date).primary).toMatchObject({ label: '继续这次学习', request: {} })
    const invalid = createInitialData(); invalid.words[0].english = 'pencil'; invalid.words[0].wordType = 'school'
    const result = learningRecommendation(invalid, date)
    expect(result.needsContentReview).toBe(true); expect(result.primary).toBeUndefined()
  })
})

describe('ContentValidator and real media eligibility', () => {
  it('warns Animals/pencil mismatch, requires adult acknowledgement and invalidates it after content changes', () => {
    const data = createInitialData(); data.words[0].english = 'pencil'; data.words[0].wordType = 'school'
    const before = structuredClone(data)
    expect(contentIssues(data, 'demo-animals').some(issue => issue.code === 'theme')).toBe(true)
    expect(() => beginSession(data, date)).toThrow('家长')
    const confirmed = acknowledgeThemeWarnings(data, 'demo-animals')
    expect(lessonContentBlockers(confirmed, 'demo-animals', ['demo-cat'])).toEqual([])
    expect(beginSession(confirmed, date).activeSession).toBeDefined()
    confirmed.words[0].english = 'ruler'
    expect(lessonContentBlockers(confirmed, 'demo-animals', ['demo-cat']).length).toBeGreaterThan(0)
    expect(data).toEqual(before)
  })
  it('rejects missing English/Chinese and broken Unit/Pattern relations, while missing pictures degrade safely', () => {
    const data = createInitialData()
    data.words[0].english = ''
    data.words[1].chinese = ''
    data.units[0].sentencePatternIds.push('unknown')
    const issues = contentIssues(data, 'demo-animals')
    expect(issues.filter(issue => issue.severity === 'error').map(issue => issue.code)).toEqual(expect.arrayContaining(['english', 'chinese', 'pattern']))
    expect(() => beginSession(data, date)).toThrow()
    const noImage = sessionPlannerFixture()
    expect(contentIssues(noImage, 'demo-animals').some(issue => issue.code === 'image')).toBe(true)
    expect(beginSession(noImage, date).activeSession).toBeDefined()
  })
  it('keeps long/unrelated teacher examples stored but avoids turning them into sentence exercises', () => {
    const data = createInitialData(); data.words[0].example = 'I really like this beautiful cat in the garden.'
    const original = structuredClone(data.words[0])
    expect(contentIssues(data, 'demo-animals').some(issue => issue.code === 'example')).toBe(true)
    const plan = beginSession(data, date).activeSession!.questionPlan
    expect(plan.filter(item => item.wordId === 'demo-cat').some(item => exerciseType(item).startsWith('sentence'))).toBe(false)
    expect(data.words[0]).toEqual(original)
  })
  it('checks missing/corrupt media, skips affected picture questions, and retains textbook media references', async () => {
    const data = createInitialData()
    for (const word of data.words) { word.id = `custom-${word.english}`; word.imageMediaId = `image-${word.english}` }
    data.units[0].wordIds = data.words.map(word => word.id)
    const before = structuredClone(data.words)
    const started = await beginVerifiedSession(data, date, {}, async id => id.endsWith('cat') ? new Blob(['bad'], { type: 'image/png' }) : undefined, async () => false)
    expect(started.activeSession!.questionPlan.some(question => ['image-word', 'listen-image'].includes(exerciseType(question)))).toBe(false)
    expect(started.activeSession!.unavailableVisualWordIds).toHaveLength(5)
    expect(started.words).toEqual(before)
    expect(isAppData(started)).toBe(true)
  })
  it('uses valid two-image choices, and bypasses media reads when resuming an active session', async () => {
    const data = createInitialData()
    for (const word of data.words) { word.id = `custom-${word.english}`; word.imageMediaId = `image-${word.english}` }
    data.units[0].wordIds = data.words.map(word => word.id)
    const started = await beginVerifiedSession(data, date, {}, async id => ['image-cat','image-dog'].includes(id) ? new Blob(['valid'], { type: 'image/png' }) : undefined, async () => true)
    const pictures = started.activeSession!.questionPlan.filter(question => exerciseType(question) === 'listen-image')
    expect(pictures.length).toBeGreaterThan(0); expect(pictures.every(question => question.optionIds?.length === 2)).toBe(true)
    const reader = vi.fn()
    expect(await beginVerifiedSession(started, date, {}, reader)).toBe(started); expect(reader).not.toHaveBeenCalled()
  })
  it('keeps valid SVG pictures when bitmap decoding is unsupported but the browser image element succeeds', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('SVG bitmap unsupported')))
    vi.stubGlobal('Image', class { src = ''; decode = vi.fn().mockResolvedValue(undefined) })
    const data = createInitialData()
    for (const word of data.words) { word.id = `custom-${word.english}`; word.imageMediaId = `image-${word.english}` }
    data.units[0].wordIds = data.words.map(word => word.id)
    const started = await beginVerifiedSession(data, date, {}, async () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' }))
    expect(started.activeSession!.unavailableVisualWordIds).toEqual([])
    expect(started.activeSession!.questionPlan.some(question => exerciseType(question) === 'listen-image')).toBe(true)
  })
})

describe('Ability displays and session summaries', () => {
  it('uses all skills and actual multi-day stability for five stars instead of a legacy high mastery', () => {
    const data = createInitialData(); markPlannerWord(data, 'demo-cat', 4.5)
    data.wordProgress['demo-cat'].mastery = 5
    expect(wordStars(data, 'demo-cat', date)).toBe(3)
    data.wordProgress['demo-cat'].successfulDays = ['2026-10-01','2026-10-03']
    expect(wordStars(data, 'demo-cat', date)).toBe(4)
    data.wordProgress['demo-cat'].successfulDays = ['2026-10-01','2026-10-03','2026-10-05']
    expect(wordStars(data, 'demo-cat', date)).toBe(5)
    data.wordProgress['demo-cat'].listening = 1
    expect(wordStars(data, 'demo-cat', date)).toBeLessThan(5)
  })
  it('shows one star for introduced words and two for basic meaning/listening evidence without changing the scores', () => {
    const data = createInitialData()
    expect(wordStars(data, 'demo-cat', date)).toBe(0)
    const started = beginSession(data, date)
    started.wordProgress['demo-cat'] = introduceWord(undefined, 'demo-cat', date)
    expect(wordStars(started, 'demo-cat', date)).toBe(1)
    started.wordProgress['demo-cat'].meaning = 0.45; started.wordProgress['demo-cat'].listening = 0.55
    const before = structuredClone(started.wordProgress)
    expect(wordStars(started, 'demo-cat', date)).toBe(2)
    expect(started.wordProgress).toEqual(before)
  })
  it('records real skill gains, keeps them stable in completed history and separates weak/familiar words', () => {
    const data = finishPlannerSession(beginSession(createInitialData(), date), true)
    const session = data.sessionHistory[0]
    const report = sessionSummary(data, session, date)
    expect(report.learned).toHaveLength(5); expect(report.weak).toContain('demo-rabbit')
    expect(session.skillGains!.meaning).toBeGreaterThan(0)
    const stored = structuredClone(session.skillGains)
    data.wordProgress['demo-cat'].meaning = 5
    expect(sessionSummary(data, session, date).improvement).toBe(report.improvement)
    expect(session.skillGains).toEqual(stored)
    markPlannerWord(data, 'demo-cat', 3)
    expect(sessionSummary(data, session, date).familiar).toContain('demo-cat')
  })
  it('does not invent improvement in old sessions without starting snapshots', () => {
    const data = beginSession(createInitialData(), date)
    delete data.activeSession!.startingSkills
    expect(sessionSkillGains(data, data.activeSession!)).toEqual({ meaning:0,listening:0,spelling:0,sentence:0 })
    expect(sessionSummary(data, data.activeSession!, date).improvement).not.toContain('更熟练')
    expect(isAppData(data)).toBe(true)
  })
})

describe('Progressive spelling and UI contracts', () => {
  it('selects single blank, multiple blanks, letter ordering, then rare stable full input', () => {
    const data = createInitialData(); const rabbit = data.words[4]
    for (const [score, expected] of [[0,'missing-letter'],[2,'missing-letters'],[3,'letter-order'],[4,'letter-order']] as const) {
      markPlannerWord(data, rabbit.id, score)
      expect(spellingExercise(data, rabbit)).toBe(expected)
    }
    data.wordProgress[rabbit.id].successfulDays = ['2026-10-01','2026-10-03','2026-10-05']
    expect(spellingExercise(data, rabbit)).toBe('full-spelling')
  })
  it('supports duplicated letters, multiple holes, independent checks and normalized full input', () => {
    const data = createInitialData(); const rabbit = data.words[4]
    const multiple = buildWordQuestion(data, rabbit, 'missing-letters', 0)!
    expect(multiple.prompt.match(/_/g)).toHaveLength(2)
    expect(canSubmitQuestionAnswer(multiple, multiple.correctAnswer)).toBe(true)
    const order = buildWordQuestion(data, rabbit, 'letter-order', 0)!
    expect(order.optionIds!.filter(letter => letter === 'b')).toHaveLength(2)
    expect(canSubmitQuestionAnswer(order, order.correctAnswer)).toBe(true)
    const full = buildWordQuestion(data, rabbit, 'full-spelling', 0)!
    expect(canSubmitQuestionAnswer(full, ' Rabbit ')).toBe(true)
    expect(canSubmitQuestionAnswer(full, '')).toBe(false)
    const started = beginSession(data, date)
    started.activeSession!.stage = 'spell'; started.activeSession!.questionPlan = [full]
    const result = submitQuestionAnswer(started, ' Rabbit ', { date })
    expect(result.feedback).toBe('correct'); expect(result.data.activeSession!.answers[0].hintUsed).toBe(false)
  })
  it('does not give advanced output to beginners and prioritizes the current spelling level', () => {
    const data = createInitialData()
    for (const word of data.words) markPlannerWord(data, word.id, 4)
    data.wordProgress['demo-rabbit'].spelling = 2
    const questions = createQuestionPlan(data, 'demo-animals', [], ['demo-rabbit','demo-cat'], date).questions
    expect(questions.find(question => question.wordId === 'demo-rabbit')?.type).toBe('missing-letters')
    const beginner = beginSession(createInitialData(), date).activeSession!.questionPlan
    expect(beginner.some(question => ['letter-order','full-spelling','missing-letters'].includes(question.type))).toBe(false)
  })
  it('renders typed and letter answers with correct/wrong states without sentence scaffolding leaks', () => {
    const data = createInitialData()
    for (const type of ['full-spelling','letter-order','missing-letters'] as const) {
      const question = buildWordQuestion(data, data.words[4], type, 0)!
      const html = renderToStaticMarkup(<AnswerCard question={question} words={data.words} selected={question.correctAnswer} feedback="correct" onSelect={noOp} onAudio={noOp} onSlowAudio={noOp} />)
      expect(html).toContain('correct')
      if (type === 'full-spelling') expect(html).toContain('spellCheck="false"')
      if (type === 'letter-order') { expect(html).toContain('rabbit'); expect(html).not.toContain('听完整句子') }
    }
  })
})
