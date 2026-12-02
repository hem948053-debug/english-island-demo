import type { Unit } from '../types/content'

export const MAX_NEW_WORDS_PER_SESSION = 5
export const RECOMMENDED_NEW_WORDS_PER_DAY = 10

export interface LessonOutline {
  id: string
  unitId: string
  order: number
  wordIds: string[]
}

export function buildLessonOutlines(unit: Unit): LessonOutline[] {
  const lessons: LessonOutline[] = []
  for (let start = 0; start < unit.wordIds.length; start += MAX_NEW_WORDS_PER_SESSION) {
    lessons.push({
      id: `${unit.id}:lesson:${lessons.length + 1}`,
      unitId: unit.id,
      order: lessons.length,
      wordIds: unit.wordIds.slice(start, start + MAX_NEW_WORDS_PER_SESSION),
    })
  }
  return lessons
}
