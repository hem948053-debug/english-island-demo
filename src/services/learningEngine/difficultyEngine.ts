import type { AppData } from '../../types/app'
import type { Word } from '../../types/content'

export function spellingExercise(data: AppData, word: Word): 'missing-letter' | 'missing-letters' | 'letter-order' | 'full-spelling' {
  const progress = data.wordProgress[word.id]
  if (word.english.length === 1 && progress && progress.spelling >= 2.5) return 'full-spelling'
  if (!progress || progress.spelling < 1.5 || word.english.length < 4 && progress.spelling < 2.5) return 'missing-letter'
  if (progress.spelling < 2.5) return word.english.length < 4 ? 'missing-letter' : 'missing-letters'
  if (progress.spelling < 3.5 || progress.successfulDays.length < 3) return 'letter-order'
  return 'full-spelling'
}
