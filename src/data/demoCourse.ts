import type { AppData } from '../types/app'
import { SCHEMA_VERSION } from '../types/app'

const stamp = '2026-01-01T00:00:00.000Z'
const demoWords = [
  ['cat', '猫', '/kæt/', 'This is a cat.'],
  ['dog', '狗', '/dɒɡ/', 'This is a dog.'],
  ['bird', '鸟', '/bɜːrd/', 'This is a bird.'],
  ['fish', '鱼', '/fɪʃ/', 'This is a fish.'],
  ['rabbit', '兔子', '/ˈræbɪt/', 'This is a rabbit.'],
] as const

export function createInitialData(): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    sessionHistory: [], dailyStats: {}, rewardLedger: { lessonIds: [], reviewKeys: [], eggDates: [] },
    courses: [{
      id: 'demo-course', title: '英语小岛示范课程', description: '用于体验的数据，后续可以替换为学校教材。',
      unitIds: ['demo-animals'], active: true, createdAt: stamp, updatedAt: stamp,
    }],
    units: [{
      id: 'demo-animals', courseId: 'demo-course', title: 'Unit 1 Animals', order: 0,
      theme: 'animals', wordIds: demoWords.map(([english]) => `demo-${english}`),
      sentencePatternIds: ['demo-this-is'], status: 'ready', learningObjectives: ['听懂常见动物词', '看图认出英文', '理解 This is a ___.'],
    }],
    words: demoWords.map(([english, chinese, phonetic, example], order) => ({
      id: `demo-${english}`, english, chinese, phonetic, example,
      unitId: 'demo-animals', order, createdAt: stamp, updatedAt: stamp,
    })),
    sentencePatterns: [{
      id: 'demo-this-is', unitId: 'demo-animals', template: 'This is a ___.',
      chinese: '这是一只……', examples: demoWords.map(([english]) => `This is a ${english}.`), order: 0, compatibleWordTypes: ['animal'], difficulty: 1,
    }],
    wordProgress: {},
    userProgress: {
      coins: 0, stars: 0, completedDays: [], completedLessonIds: [], completedUnitIds: [],
      activeCourseId: 'demo-course', activeUnitId: 'demo-animals',
    },
    petState: { egg: { progress: 0, target: 7, status: 'growing' }, unlockedPetIds: [] },
    settings: { showPhonetic: false, soundEnabled: true, ttsRate: 0.85, difficultyProfile: 'beginner-primary' },
  }
}
