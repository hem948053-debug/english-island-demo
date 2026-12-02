import type { Word } from '../types/content'

const demoAnimals = new Set(['cat', 'dog', 'bird', 'fish', 'rabbit'])

export function demoAnimal(word: Word): 'cat' | 'dog' | 'bird' | 'fish' | 'rabbit' | undefined {
  const value = word.english.trim().toLowerCase()
  return word.id === `demo-${value}` && demoAnimals.has(value) ? value as 'cat' | 'dog' | 'bird' | 'fish' | 'rabbit' : undefined
}

export function hasVisual(word: Word): boolean {
  return Boolean(word.imageMediaId || demoAnimal(word))
}
