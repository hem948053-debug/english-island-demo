import { describe, expect, it } from 'vitest'
import { createInitialData } from '../../data/demoCourse'
import type { AudioEvidence } from '../../types/learning'
import { completedAudio } from '../../testing/heardAudioFixture'
import { advanceLearn, beginSession, recordQuestionAudio, submitQuestionAnswer } from '../sessionService'
import { createWordSkillProgress, recordAnswer } from './masteryEngine'
import { validAudioEvidence } from './audioEvidence'
import { updateWordProgress } from '../reviewService'
import { isAppData } from '../../utils/validation'

function listeningSession() {
  let data = beginSession(createInitialData(), '2026-10-19')
  while (data.activeSession!.stage === 'learn') data = advanceLearn(data, '2026-10-19')
  const session = data.activeSession!
  const q = session.questionPlan.find(item => item.type === 'listen-word' || item.type === 'listen-image')!
  session.questionPlan = [q]; session.currentQuestionIndex = 0; session.currentQuestionId = q.id; session.stage = 'listen'
  data.wordProgress[q.wordId!] = { ...createWordSkillProgress(q.wordId!), meaning: 4, listening: 4, spelling: 4, sentence: 4, overallMastery: 4,
    firstSeenAt: '2026-10-01', nextReviewAt: '2026-10-19', successfulDays: ['2026-10-01'], reviewSchedule: { intervalDays: 2, successStreak: 1, lapses: 0 } }
  return data
}
describe('auditory answers require actual completed stimulus', () => {
  it.each(['missing', 'attempted', 'started', 'cancelled', 'failed', 'muted', 'wrong-question', 'wrong-session', 'wrong-text', 'no-start', 'disabled-sound'])('does not award independent listening or spacing for %s', status => {
    let data = listeningSession()
    const session = data.activeSession!, q = session.questionPlan[0], before = structuredClone(data.wordProgress[q.wordId!])
    let audio: AudioEvidence | undefined = completedAudio(q.id, q.audioText, session.id)
    if (['attempted', 'started', 'cancelled', 'failed', 'muted'].includes(status)) audio.status = status as AudioEvidence['status']
    if (status === 'missing') audio = undefined
    if (audio && status === 'wrong-question') audio.questionId = 'other'
    if (audio && status === 'wrong-session') audio.sessionId = 'old-session'
    if (audio && status === 'wrong-text') audio.text = 'unrelated'
    if (audio && status === 'no-start') delete audio.startedAt
    if (status === 'disabled-sound') data.settings.soundEnabled = false
    data = submitQuestionAnswer(data, q.correctAnswer, { date: '2026-10-19', audioEvidence: audio }).data
    const next = data.wordProgress[q.wordId!]
    expect(next.listening).toBe(before.listening)
    expect(next.successfulDays).toEqual(before.successfulDays)
    expect(next.reviewSchedule).toEqual(before.reviewSchedule)
    expect(next.nextReviewAt).toBe(before.nextReviewAt)
    expect(data.activeSession!.answers[0].evidenceStatus).toBe('unverified-audio')
    // Invalid externally supplied receipts do not get persisted as alleged proof.
  })
  it.each(['manual', 'slow', 'auto'] as const)('accepts completed %s playback, without scoring each replay', mode => {
    let data = listeningSession()
    const session = data.activeSession!, q = session.questionPlan[0]
    const audio = { ...completedAudio(q.id, q.audioText, session.id), mode, rate: mode === 'slow' ? 0.68 : 0.85 }
    data = recordQuestionAudio(data, session.id, q.id, audio)
    data = recordQuestionAudio(data, session.id, q.id, { ...audio, id: 'second-completed' })
    expect(data.wordProgress[q.wordId!].listening).toBe(4)
    data = submitQuestionAnswer(data, q.correctAnswer, { date: '2026-10-19' }).data
    expect(data.wordProgress[q.wordId!].listening).toBe(q.type === 'listen-word' ? 4.65 : 4.55)
    expect(data.wordProgress[q.wordId!].successfulDays).toContain('2026-10-19')
    expect(data.activeSession!.answers[0].evidenceStatus).toBe('verified')
    expect(isAppData(data)).toBe(true)
    expect(() => submitQuestionAnswer(data, q.correctAnswer)).toThrow()
  })
  it('resumes old attempted-only sessions with manual recovery, never infers playback from autoplay IDs', () => {
    let data = listeningSession()
    const q = data.activeSession!.questionPlan[0], id = data.activeSession!.id
    data.activeSession!.autoPlayedQuestionIds = [q.id]
    data = JSON.parse(JSON.stringify(data))
    expect(submitQuestionAnswer(data, q.correctAnswer).data.activeSession!.answers[0].evidenceStatus).toBe('unverified-audio')
    data = recordQuestionAudio(data, id, q.id, completedAudio(q.id, q.audioText, id))
    data = JSON.parse(JSON.stringify(data))
    expect(submitQuestionAnswer(data, q.correctAnswer).data.activeSession!.answers[0].evidenceStatus).toBe('verified')
  })
  it('does not penalize a listening error when no sound reached the learner', () => {
    const data = listeningSession(), q = data.activeSession!.questionPlan[0], before = data.wordProgress[q.wordId!]
    const wrong = q.optionIds!.find(option => option !== q.correctAnswer)!
    const next = submitQuestionAnswer(data, wrong).data
    expect(next.wordProgress[q.wordId!].listening).toBe(before.listening)
    expect(next.wordProgress[q.wordId!].wrongCount).toBe(before.wrongCount)
    expect(next.activeSession!.questionFeedback).toBe('retry')
  })
  it('blocks low-level and old review adapters from inventing hearing or mixed sentence gains', () => {
    const progress = createWordSkillProgress('synthetic')
    expect(updateWordProgress(progress, 'synthetic', 'listen-word', true, '2026-10-19').listening).toBe(0)
    const next = recordAnswer(progress, { evidenceId: 'synthetic', wordId: 'synthetic', question: { id: 'q', type: 'sentence', variant: 'listen' },
      correct: true, date: '2026-10-19', answeredAt: '2026-10-19T12:00:00Z', attemptNumber: 1, hintUsed: false })
    expect([next.listening, next.sentence, next.successfulDays.length]).toEqual([0, 0, 0])
    expect(validAudioEvidence(completedAudio('q'), 'q', 'another text')).toBe(false)
  })
})
