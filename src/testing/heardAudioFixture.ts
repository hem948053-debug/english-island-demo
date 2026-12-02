/** Synthetic playback receipts for algorithm tests whose scenario explicitly assumes the prompt was heard.
 * This is not an audio-device test. Negative audio tests import the real service directly.
 */
import type { AppData } from '../types/app'
import type { AudioEvidence } from '../types/learning'
import { answerCurrent, submitQuestionAnswer, type AnswerOptions } from '../services/sessionService'

export function completedAudio(questionId: string, text = 'Synthetic audio prompt', sessionId?: string): AudioEvidence {
  return { id: `synthetic:${questionId}`, questionId, sessionId, text, mode: 'manual', rate: 0.85, source: 'recording', status: 'completed',
    attemptedAt: '2026-10-01T00:00:00Z', startedAt: '2026-10-01T00:00:00Z', completedAt: '2026-10-01T00:00:01Z' }
}
export function heardOptions(data: AppData): AnswerOptions {
  const session = data.activeSession!, question = session.questionPlan[session.currentQuestionIndex]
  const text = question.audioText ?? data.words.find(word => word.id === question.wordId)?.english ?? 'Synthetic audio prompt'
  return { audioEvidence: completedAudio(question.id, text, session.id) }
}
export const submitHeardAnswer = (data: AppData, answer: string, options: AnswerOptions = {}) => submitQuestionAnswer(data, answer, { ...heardOptions(data), ...options })
export const answerHeardCurrent = (data: AppData, answer: string, options: AnswerOptions = {}) => answerCurrent(data, answer, { ...heardOptions(data), ...options })
