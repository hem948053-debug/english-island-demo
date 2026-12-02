import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createInitialData } from '../data/demoCourse'
import type { AudioEvidence, Question } from '../types/learning'
import { beginSession, submitQuestionAnswer } from './sessionService'
import { familyTestReport } from './familyTestService'
import { FamilyTestPanel } from '../pages/admin/FamilyTestPanel'

const date = '2026-10-20'
function fixture(type: Question['type'] = 'listen-word') {
  const data = beginSession(createInitialData(), date)
  const session = data.activeSession!, word = data.words[0]
  const question: Question = { id: 'report-question', type, wordId: word.id, prompt: '合成报告题',
    variant: type === 'sentence-order' ? 'order' : 'choice', sentenceScaffold: type === 'sentence-order' ? 'audio' : undefined,
    audioText: type === 'image-word' ? undefined : word.english, correctAnswer: word.id, optionIds: data.words.map(w => w.id), attempts: 0 }
  session.stage = type === 'image-word' ? 'imageWord' : type === 'sentence-order' ? 'sentence' : 'listen'
  session.questionPlan = [question]; session.currentQuestionIndex = 0; session.currentQuestionId = question.id
  const audio: AudioEvidence = { id: 'report-audio', questionId: question.id, sessionId: session.id, text: word.english, rate: 0.85, mode: 'manual',
    status: 'completed', source: 'recording', attemptedAt: `${date}T09:59:00Z`, startedAt: `${date}T09:59:01Z`, completedAt: `${date}T09:59:02Z` }
  return { data, session, question, word, audio }
}
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${date}T10:00:00Z`)) })
afterEach(() => { vi.useRealTimers() })

describe('F4: parent report separates raw choices and tested evidence', () => {
  it.each(['muted', 'failed', 'cancelled', 'attempted', 'started', 'missing', 'wrong-session', 'wrong-question'] as const)('does not call a correct choice with %s audio a verified test', status => {
    const { data, question, word, audio } = fixture()
    if (status === 'muted') data.settings.soundEnabled = false
    else if (status === 'wrong-session') audio.sessionId = 'another-session'
    else if (status === 'wrong-question') audio.questionId = 'another-question'
    else if (status !== 'missing') audio.status = status
    const next = submitQuestionAnswer(data, question.correctAnswer, { audioEvidence: status === 'missing' ? undefined : audio }).data
    const raw = structuredClone(next)
    const report = familyTestReport(next, date)
    expect(report.answerEvidence).toMatchObject({ attempts: 1, errors: 0, verifiedAttempts: 0, unverifiedAudioAttempts: 1, unknownEvidenceAttempts: 0 })
    expect(report.difficulties[0]).toMatchObject({ skill: 'listening', attempts: 1, errors: 0, verifiedAttempts: 0, unverifiedAudioAttempts: 1 })
    expect(next.wordProgress[word.id].listening).toBe(0)
    expect(next).toEqual(raw)
  })
  it.each(['manual', 'slow'] as const)('counts completed %s playback once, without counting replays or duplicated session copies', mode => {
    const { data, question, audio } = fixture()
    audio.mode = mode; audio.rate = mode === 'slow' ? 0.65 : 0.85
    const next = submitQuestionAnswer(data, question.correctAnswer, { audioEvidence: audio }).data
    next.activeSession!.audioEvidence = { [question.id]: [audio, { ...audio, id: 'replay' }] }
    next.sessionHistory.push(structuredClone(next.activeSession!))
    const report = familyTestReport(next, date)
    expect(report.answerEvidence).toMatchObject({ attempts: 1, verifiedAttempts: 1, verifiedErrors: 0, unverifiedAudioAttempts: 0 })
  })
  it('labels legacy/unknown evidence separately and rechecks invalid linked audio instead of trusting a status flag alone', () => {
    const { data, question, audio } = fixture()
    const next = submitQuestionAnswer(data, question.correctAnswer, { audioEvidence: audio }).data
    const first = next.activeSession!.answers[0]
    first.audioEvidence!.sessionId = 'stale-session'
    next.activeSession!.answers.push({ ...first, evidenceId: 'legacy', evidenceSource: 'legacy', evidenceStatus: undefined, audioEvidence: undefined })
    const report = familyTestReport(next, date)
    expect(report.answerEvidence).toMatchObject({ attempts: 2, verifiedAttempts: 0, unverifiedAudioAttempts: 1, unknownEvidenceAttempts: 1 })
  })
  it('retains wrong raw history and distinguishes unverified errors from verified errors', () => {
    const { data, question } = fixture()
    const wrong = question.optionIds!.find(id => id !== question.correctAnswer)!
    const next = submitQuestionAnswer(data, wrong).data
    const report = familyTestReport(next, date)
    expect(report.wrongWords[0]).toMatchObject({ errors: 1, verifiedErrors: 0, unverifiedAudioErrors: 1 })
    expect(report.difficulties[0]).toMatchObject({ attempts: 1, errors: 1, verifiedAttempts: 0, verifiedErrors: 0 })
  })
  it('counts non-audio tests as verified without confusing hints with independent mastery', () => {
    const { data, question } = fixture('image-word')
    const next = submitQuestionAnswer(data, question.correctAnswer, { hintUsed: true }).data
    expect(familyTestReport(next, date).answerEvidence).toMatchObject({ attempts: 1, verifiedAttempts: 1, unverifiedAudioAttempts: 0 })
    expect(next.activeSession!.answers[0].hintUsed).toBe(true)
  })
  it('requires verified audio for a sentence question with audio scaffolding too', () => {
    const { data, question } = fixture('sentence-order')
    // Raw historical record: sentence-order normalizes a token array in live UI.
    data.activeSession!.answers = [{ questionId: question.id, questionType: question.type, wordId: question.wordId, skill: 'sentence', answer: 'x', correct: true,
      evidenceId: 'sentence-audio', answeredAt: `${date}T10:00:00Z`, attemptNumber: 1, hintUsed: false, evidenceSource: 'recorded', evidenceStatus: 'unverified-audio' }]
    expect(familyTestReport(data, date).difficulties[0]).toMatchObject({ skill: 'sentence', verifiedAttempts: 0, unverifiedAudioAttempts: 1 })
  })
  it('shows all evidence labels in the existing parent panel and exports the same distinction', () => {
    const { data, question } = fixture()
    const next = submitQuestionAnswer(data, question.correctAnswer).data
    const markup = renderToStaticMarkup(<FamilyTestPanel data={next} run={() => false} />)
    expect(markup).toContain('原始作答')
    expect(markup).toContain('有效受测')
    expect(markup).toContain('音频未验证')
    expect(markup).toContain('不等于独立掌握')
    expect(JSON.parse(JSON.stringify(familyTestReport(next, date))).answerEvidence.unverifiedAudioAttempts).toBe(1)
  })
})
