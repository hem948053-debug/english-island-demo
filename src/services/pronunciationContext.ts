import type { AppData } from '../types/app'
import type { Question } from '../types/learning'
import type { PronunciationPurpose } from './appPlatform'

// Resolve from the existing exercise, rather than changing persisted question IDs/schema.
export function questionPronunciationPurpose(data: AppData, question: Question): PronunciationPurpose {
  if (question.textbook) {
    const exercise = data.units.flatMap(unit => unit.textbook?.exercises ?? [])
      .find(exercise => exercise.id === question.textbook!.exerciseId)
    if (exercise?.section === 'letters') return 'letter'
  }
  return question.textbook || question.type.startsWith('sentence') ? 'sentence' : 'word'
}
