import type { AppData } from '../../types/app'
import type { Question } from '../../types/learning'
import type { TextbookExercise } from '../../types/content'
import { requiresAudioEvidence, validAudioEvidence } from './audioEvidence'
import { policyAllowsQuestion } from './learningPolicy'

export type TextbookSection = TextbookExercise['section']
export function buildTextbookQuestions(data: AppData, unitId: string, section: TextbookSection): Question[] {
  const unit = data.units.find(item => item.id === unitId)
  const exercises = unit?.textbook?.exercises.filter(item => item.section === section) ?? []
  // Reuse actual Session evidence: latest uncorrected exercises come first on the next visit.
  const last = new Map<string, boolean>()
  for (const session of data.sessionHistory.filter(item => item.unitId === unitId)) {
    for (const answer of session.answers) {
      const q = session.questionPlan.find(item => item.id === answer.questionId)
      if (q?.textbook) last.set(q.textbook.exerciseId, answer.correct && answer.attemptNumber === 1 && !answer.hintUsed
        && (!requiresAudioEvidence(q) || validAudioEvidence(answer.audioEvidence, q.id, q.audioText, session.id)))
    }
  }
  return [...exercises].sort((a, b) => Number(last.get(a.id) !== false) - Number(last.get(b.id) !== false)).map<Question>(item => ({
    id: `textbook:${item.id}`, type: item.kind === 'order' ? 'textbook-order' : 'textbook-choice',
    phase: item.skill === 'listening' ? 'listening' : item.skill === 'spelling' ? 'spelling' : item.skill === 'sentence' ? 'application' : 'understanding',
    wordId: item.wordId, prompt: item.prompt, optionIds: [...item.options], correctAnswer: item.answer,
    variant: item.kind === 'order' ? 'order' : item.audioText ? 'listen' : 'choice', attempts: 0,
    audioText: item.audioText, slowAudioEnabled: !!item.audioText,
    textbook: { exerciseId: item.id, knowledgeId: item.knowledgeId, skill: item.skill, explanation: item.explanation, answerAudioText: item.answerAudioText },
  })).filter(question => {
    // Letters and dialogue knowledge points without a wordId retain their own explicit objective.
    if (!question.wordId) return true
    const word = data.words.find(word => word.id === question.wordId && word.unitId === unitId)
    return !!word && policyAllowsQuestion(word, question)
  })
}

export function textbookAnswer(question: Question): string {
  if (question.type !== 'textbook-order') return question.correctAnswer
  try { return (JSON.parse(question.correctAnswer) as string[]).join(' ') } catch { return '' }
}
