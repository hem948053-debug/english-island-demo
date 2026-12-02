import type { AudioEvidence, Question } from '../../types/learning'
import { skillWeights } from './skillEvidence'

export function requiresAudioEvidence(question: Pick<Question, 'type' | 'variant' | 'textbook' | 'sentenceScaffold' | 'audioText'>): boolean {
  return skillWeights(question).listening !== undefined || !!question.textbook && !!question.audioText && question.variant === 'listen'
    || question.variant === 'order' && question.sentenceScaffold === 'audio'
}
const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
export function validAudioEvidence(audio: AudioEvidence | undefined, questionId: string, text?: string, sessionId?: string): boolean {
  if (!audio || audio.status !== 'completed' || audio.questionId !== questionId || sessionId && audio.sessionId !== sessionId
    || !audio.id || typeof audio.text !== 'string' || !audio.text.trim() || !Number.isFinite(audio.rate) || audio.rate <= 0
    || !['recording', 'tts'].includes(audio.source ?? '') || !audio.startedAt || !audio.completedAt) return false
  const attempted = Date.parse(audio.attemptedAt), started = Date.parse(audio.startedAt), completed = Date.parse(audio.completedAt)
  return [attempted, started, completed].every(Number.isFinite) && attempted <= started && started <= completed
    && (!text || normalize(audio.text) === normalize(text))
}
