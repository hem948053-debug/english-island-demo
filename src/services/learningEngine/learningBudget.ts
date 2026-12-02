export type StudyMinutes = 5 | 10 | 15
export const STUDY_MODES = [
  { minutes: 5 as const, label: '轻松学习', newWords: 2, reviewWords: 4, lessonQuestions: 10 },
  { minutes: 10 as const, label: '正常学习', newWords: 5, reviewWords: 8, lessonQuestions: 18 },
  { minutes: 15 as const, label: '挑战学习', newWords: 5, reviewWords: 8, lessonQuestions: 22 },
]
export function learningBudget(minutes: StudyMinutes = 10) { return STUDY_MODES.find(mode => mode.minutes === minutes) ?? STUDY_MODES[1] }
