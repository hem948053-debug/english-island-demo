import type { Question, QuestionType } from '../../types/learning'
import type { Skill } from '../../types/progress'

export const SKILLS: Skill[] = ['meaning', 'listening', 'spelling', 'sentence']
export const QUESTION_TYPES: QuestionType[] = ['listen-image', 'listen-word', 'image-word', 'spell', 'sentence', 'adventure', 'chinese-word', 'missing-letter', 'missing-letters', 'letter-order', 'full-spelling', 'sentence-fill', 'sentence-order', 'sentence-listening', 'textbook-choice', 'textbook-order']
export function skillWeights(question: Pick<Question, 'type' | 'variant' | 'textbook'>): Partial<Record<Skill, number>> {
  switch (question.type) {
    case 'textbook-choice': case 'textbook-order': return { [question.textbook?.skill ?? 'meaning']: 0.55 }
    case 'image-word': return { meaning: 0.45 }
    case 'chinese-word': return { meaning: 0.6 }
    case 'listen-image': return { listening: 0.55 }
    case 'listen-word': return { listening: 0.65 }
    case 'spell': case 'missing-letter': return { spelling: 0.65 }
    case 'missing-letters': return { spelling: 0.7 }
    case 'letter-order': return { spelling: 0.75 }
    case 'full-spelling': return { spelling: 0.9 }
    case 'sentence-fill': return { sentence: 0.65 }
    case 'sentence-order': return { sentence: 0.7 }
    case 'sentence-listening': return { listening: 0.55, sentence: 0.35 }
    case 'sentence': return question.variant === 'listen' ? { listening: 0.55, sentence: 0.35 } : { sentence: question.variant === 'order' ? 0.7 : 0.65 }
    case 'adventure': return question.variant === 'visual' ? { listening: 0.55 } : question.variant === 'blank' ? { spelling: 0.65 } : { meaning: 0.45 }
  }
}

export function primarySkill(question: Pick<Question, 'type' | 'variant' | 'textbook'>): Skill {
  return Object.keys(skillWeights(question))[0] as Skill
}
