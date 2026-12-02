export type UnitTheme = 'home' | 'school' | 'animals' | 'food' | 'colors' | 'forest' | 'beach' | 'travel' | 'custom'
export type WordType = 'noun' | 'animal' | 'food' | 'person' | 'school' | 'color' | 'number' | 'verb' | 'adjective' | 'other'

export interface Course {
  id: string
  title: string
  description?: string
  unitIds: string[]
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface Unit {
  textbook?: TextbookUnit
  contentAcknowledgements?: string[]
  id: string
  courseId: string
  title: string
  order: number
  theme: UnitTheme
  wordIds: string[]
  sentencePatternIds: string[]
  status: 'draft' | 'ready'
  learningObjectives: string[]
}

export interface Word {
  learningPolicy?: LearningPolicy
  textbook?: TextbookWord
  id: string
  english: string
  chinese: string
  phonetic?: string
  example?: string
  exampleChinese?: string
  exampleSource?: 'auto' | 'manual'
  imageMediaId?: string
  audioMediaId?: string
  category?: string
  wordType?: WordType
  unitId: string
  order: number
  createdAt: string
  updatedAt: string
}

/** Explicit curricular decision, never inferred from missing questions. */
export interface LearningPolicy {
  requiredSkills: import('./progress').Skill[]
  exemptions: Partial<Record<import('./progress').Skill, string>>
  rationale: string
  confirmedAt: string
}

export interface TextbookWord {
  page: number
  core: boolean
  kind: 'word' | 'expression'
  hint: string
}

export interface TextbookDialogue {
  id: string
  title: string
  page: number
  source: 'textbook' | 'practice'
  roleHint: string
  lines: Array<{ speaker: string; english: string; chinese: string }>
}

export interface TextbookExercise {
  id: string
  section: 'vocabulary' | 'communication' | 'letters'
  kind: 'choice' | 'order'
  skill: 'meaning' | 'listening' | 'spelling' | 'sentence'
  knowledgeId: string
  wordId?: string
  dialogueId?: string
  source: 'practice'
  prompt: string
  options: string[]
  answer: string
  explanation: string
  audioText?: string
  answerAudioText?: string
}

export interface TextbookUnit {
  edition: string
  bigQuestion: string
  letters: string[]
  dialogues: TextbookDialogue[]
  exercises: TextbookExercise[]
  expansions: Array<{ english: string; chinese: string; relatedWordIds: string[]; hint: string }>
}

export interface SentencePattern {
  id: string
  unitId: string
  template: string
  chinese?: string
  examples: string[]
  order: number
  compatibleWordTypes: WordType[]
  difficulty: number
}
