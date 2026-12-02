import type { UnitTheme, Word, WordType } from '../types/content'

const knownTypes: WordType[] = ['noun', 'animal', 'food', 'person', 'school', 'color', 'number', 'verb', 'adjective', 'other']
const categoryTypes: Record<string, WordType> = {
  animals: 'animal', animal: 'animal', 动物: 'animal', food: 'food', foods: 'food', 食物: 'food',
  family: 'person', people: 'person', person: 'person', 家庭: 'person', 人物: 'person',
  school: 'school', stationery: 'school', 学校: 'school', 学习用品: 'school',
  colors: 'color', colour: 'color', color: 'color', 颜色: 'color',
  numbers: 'number', number: 'number', 数字: 'number',
  verbs: 'verb', verb: 'verb', 动词: 'verb', adjectives: 'adjective', adjective: 'adjective', 形容词: 'adjective',
  noun: 'noun', 名词: 'noun',
}
const personWords = new Set(['mother', 'father', 'sister', 'brother', 'grandma', 'grandpa', 'mom', 'dad'])
const schoolWords = new Set(['book', 'pen', 'pencil', 'ruler', 'eraser', 'bag', 'desk', 'notebook'])
const colorWords = new Set(['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'black', 'white', 'brown'])
const numberWords = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'])
const verbWords = new Set(['run', 'jump', 'swim', 'sing', 'dance', 'read', 'write', 'play', 'walk'])
const adjectiveWords = new Set(['big', 'small', 'happy', 'sad', 'tall', 'short', 'good', 'little'])
const countableFoods = new Set(['apple', 'banana', 'orange', 'pear', 'grape', 'peach', 'carrot', 'egg', 'cookie'])
export const uncountableWords = new Set(['bread', 'rice', 'milk', 'water', 'juice', 'cheese', 'meat', 'soup'])
const irregularPlurals: Record<string, string> = { child: 'children', sheep: 'sheep', fish: 'fish', mouse: 'mice', person: 'people' }

export function getArticle(word: string): 'a' | 'an' {
  const value = word.trim().toLowerCase()
  if (/^(honest|hour|heir)/.test(value)) return 'an'
  if (/^(uni([^n]|$)|use|euro|one\b)/.test(value)) return 'a'
  return /^[aeiou]/.test(value) ? 'an' : 'a'
}

export function getPlural(word: string): string | undefined {
  const value = word.trim().toLowerCase()
  if (uncountableWords.has(value)) return undefined
  if (irregularPlurals[value]) return irregularPlurals[value]
  if (!/^[a-z]+$/.test(value)) return undefined
  if (/(s|x|z|ch|sh)$/.test(value)) return `${value}es`
  if (/[^aeiou]y$/.test(value)) return `${value.slice(0, -1)}ies`
  if (/(f|fe|o)$/.test(value)) return undefined
  return `${value}s`
}

export function inferWordType(word: Word, theme?: UnitTheme): WordType {
  if (word.wordType && knownTypes.includes(word.wordType)) return word.wordType
  const category = word.category?.trim().toLowerCase()
  if (category && categoryTypes[category]) return categoryTypes[category]
  const value = word.english.trim().toLowerCase()
  if (personWords.has(value)) return 'person'
  if (schoolWords.has(value)) return 'school'
  if (colorWords.has(value)) return 'color'
  if (numberWords.has(value)) return 'number'
  if (verbWords.has(value)) return 'verb'
  if (adjectiveWords.has(value)) return 'adjective'
  if (theme && categoryTypes[theme]) return categoryTypes[theme]
  return 'other'
}

function generateTemplate(word: Word, theme?: UnitTheme): string {
  const value = word.english.trim().replace(/[.!?]+$/, '')
  if (!value) return ''
  const type = inferWordType(word, theme)
  switch (type) {
    case 'person': case 'school': return `This is my ${value}.`
    case 'color': case 'adjective': return `It is ${value}.`
    case 'number': return `The number is ${value}.`
    case 'verb': return `I can ${value}.`
    case 'food': {
      if (uncountableWords.has(value.toLowerCase())) return `I like ${value}.`
      const plural = countableFoods.has(value.toLowerCase()) ? getPlural(value) : undefined
      return plural ? `I like ${plural}.` : `This is ${getArticle(value)} ${value}.`
    }
    default: return uncountableWords.has(value.toLowerCase()) ? `This is ${value}.` : `This is ${getArticle(value)} ${value}.`
  }
}

export function generateSentence(word: Word, theme?: UnitTheme): string {
  if (word.exampleSource !== 'auto' && word.example?.trim()) return word.example.trim()
  return generateTemplate(word, theme)
}

export function generateSentenceChinese(word: Word, theme?: UnitTheme): string {
  if (word.exampleSource !== 'auto' && word.example?.trim() && word.example.trim() !== generateTemplate(word, theme)) return word.exampleChinese?.trim() ?? ''
  if (word.exampleChinese?.trim() && word.exampleSource === 'manual') return word.exampleChinese.trim()
  const meaning = word.chinese.trim()
  switch (inferWordType(word, theme)) {
    case 'animal': return `这是一只${meaning}。`
    case 'person': case 'school': return `这是我的${meaning}。`
    case 'food': return `我喜欢${meaning}。`
    case 'color': return `它是${meaning}的。`
    case 'number': return `这个数字是${meaning}。`
    case 'verb': return `我会${meaning}。`
    case 'adjective': return `它是${meaning}的。`
    default: return `这是${meaning}。`
  }
}
