import { describe, expect, it } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import type { LegacyWordProgress } from '../types/progress'
import { isAppData } from '../utils/validation'
import { parseBackup } from './backupService'
import { migrateStorage } from './migrationService'
import { beginSession } from './sessionService'
import { createStorageService, STORAGE_KEY, type StoragePort } from './storageService'

// Explicit v2 shapes: no skill fields or new answer metadata exist in this fixture.
function legacyFixture() {
  const base = beginSession(createInitialData(), '2026-10-06')
  const session = base.activeSession!
  session.stage = 'imageWord'
  session.learnIndex = 5
  session.currentQuestionIndex = 1
  session.currentQuestionId = session.questionPlan[1].id
  session.autoPlayedWordIds = ['demo-cat', 'demo-dog']
  session.autoPlayedQuestionIds = [session.questionPlan[0].id]
  const catQuestion = session.questionPlan[0]
  Object.assign(catQuestion, { wordId: 'demo-cat', type: 'image-word', correctAnswer: 'demo-cat',
    optionIds: ['demo-cat', 'demo-dog', 'demo-bird', 'demo-fish'], attempts: 2 })
  const history = { ...structuredClone(session), id: 'completed-v2', status: 'completed', stage: 'completed',
    rewardClaimed: true, completedAt: '2026-10-06T02:30:00Z', reward: { stars: 3, coins: 20, eggGrowth: 1 },
    answers: [{ questionId: catQuestion.id, answer: catQuestion.correctAnswer, correct: true, answeredAt: '2026-10-06T02:00:00Z' }] }
  const progress: Record<string, LegacyWordProgress> = {
    'demo-cat': { wordId: 'demo-cat', mastery: 4.5, correctCount: 19, wrongCount: 3, firstLearnedAt: '2026-10-01',
      lastReviewedAt: '2026-10-06', nextReviewAt: '2026-10-13', lastWrongAt: '2026-10-03', dailyGain: 1.2, dailyLoss: 0.2 },
    'demo-dog': { wordId: 'demo-dog', mastery: 5, correctCount: 24, wrongCount: 0, firstLearnedAt: '2026-10-01',
      lastReviewedAt: '2026-10-05', nextReviewAt: '2026-10-19' },
  }
  return {
    ...base, schemaVersion: 2,
    units: base.units.map(({ learningObjectives: _objectives, ...unit }) => unit),
    sentencePatterns: base.sentencePatterns.map(({ compatibleWordTypes: _types, difficulty: _difficulty, ...pattern }) => pattern),
    settings: { showPhonetic: true, soundEnabled: true, ttsRate: 0.85 },
    words: base.words.map(word => ({ ...word, example: '教材人工例句保持原样', exampleSource: 'manual' as const,
      imageMediaId: word.id === 'demo-cat' ? 'cat-image' : undefined, audioMediaId: word.id === 'demo-cat' ? 'cat-audio' : undefined })),
    wordProgress: progress, activeSession: { ...session, answers: [] }, sessionHistory: [history],
    userProgress: { ...base.userProgress, coins: 137, stars: 21, completedDays: ['2026-10-06'], completedLessonIds: [session.lessonId!] },
    petState: { egg: { progress: 4, target: 7, status: 'growing' as const }, unlockedPetIds: ['rabbit'], activePetId: 'rabbit' },
    dailyStats: { '2026-10-06': { date: '2026-10-06', sessionsCompleted: 1, newWordsLearned: 5, reviewWordsCompleted: 0, questionsCompleted: 14, studyMinutes: 9 } },
    rewardLedger: { lessonIds: [session.lessonId!], reviewKeys: ['2026-10-06:review'], eggDates: ['2026-10-06'] },
  }
}

function memoryStorage(raw: string): StoragePort {
  let stored = raw
  return { getItem: () => stored, setItem: (_key, value) => { stored = value }, removeItem: () => { stored = '' } }
}

describe('skill model migration', () => {
  it('upgrades v2 without mutating the source, textbook/media, balances, pets, history or current question', () => {
    const old = legacyFixture()
    const before = structuredClone(old)
    const data = migrateStorage(old) as AppData
    expect(isAppData(data)).toBe(true)
    expect(old).toEqual(before)
    expect(data.schemaVersion).toBe(3)
    for (const key of ['courses', 'words', 'userProgress', 'petState', 'dailyStats', 'rewardLedger'] as const) expect(data[key]).toEqual(old[key])
    expect(data.activeSession).toEqual(old.activeSession)
    expect(data.sessionHistory[0].questionPlan).toEqual(old.sessionHistory[0].questionPlan)
    expect(data.sessionHistory[0].reward).toEqual(old.sessionHistory[0].reward)
    expect(data.sessionHistory[0].answers[0]).toMatchObject({ ...old.sessionHistory[0].answers[0], wordId: 'demo-cat',
      questionType: 'image-word', skill: 'meaning', attemptNumber: 2, evidenceSource: 'legacy' })
    for (const [wordId, original] of Object.entries(old.wordProgress)) expect(data.wordProgress[wordId]).toMatchObject(original)
    // Only the actual, second-attempt answer is recovered at conservative credit.
    expect(data.wordProgress['demo-cat'].meaning).toBe(0.108)
    expect(data.wordProgress['demo-cat'].listening).toBe(0)
    expect(data.wordProgress['demo-cat'].successfulDays).toEqual([])
    expect(data.wordProgress['demo-dog']).toMatchObject({ legacyMastery: 5, mastery: 5,
      meaning: 0, listening: 0, spelling: 0, sentence: 0, stage: 'introduced', successfulDays: [] })
    expect(data.units[0].learningObjectives).toEqual([])
    expect(data.sentencePatterns[0]).toMatchObject({ compatibleWordTypes: [], difficulty: 1 })
  })

  it('saves/reloads migrated data and backups idempotently, including the unit-review model', () => {
    const old = legacyFixture()
    const port = memoryStorage(JSON.stringify(old))
    const storage = createStorageService(port)
    const loaded = storage.load()
    expect(loaded.status).toBe('ready')
    if (loaded.status !== 'ready') return
    // Reading does not overwrite the original backup before a valid save.
    expect(JSON.parse(port.getItem(STORAGE_KEY)!)).toEqual(JSON.parse(JSON.stringify(old)))
    storage.save(loaded.data)
    expect(storage.load()).toEqual(loaded)
    expect(migrateStorage(loaded.data)).toEqual(loaded.data)
    const unitReview = structuredClone(loaded.data)
    unitReview.activeSession!.type = 'unit-review'
    storage.save(unitReview)
    const restored = storage.importBackup(storage.exportBackup())
    expect(restored).toEqual(JSON.parse(JSON.stringify(unitReview)))
    expect(restored.activeSession!.type).toBe('unit-review')
    const backup = parseBackup(JSON.stringify({ backupVersion: 1, exportedAt: '2026-10-07T00:00:00Z', appData: old,
      media: [{ id: 'cat-image', type: 'image/png', base64: 'AA==' }, { id: 'cat-audio', type: 'audio/mp3', base64: 'AA==' }] }))
    expect(backup.appData).toEqual(JSON.parse(JSON.stringify(loaded.data)))
    expect(backup.media.map(item => item.id)).toEqual(['cat-image', 'cat-audio'])
  })

  it.each([false, true])('upgrades v1 dailySession with completed=%s and preserves original progress', completed => {
    const v2 = legacyFixture()
    const { activeSession: _active, sessionHistory: _history, dailyStats: _stats, rewardLedger: _ledger, ...old } = v2
    const dailySession = completed ? structuredClone(v2.sessionHistory[0]) : structuredClone(v2.activeSession)
    const v1 = { ...old, schemaVersion: 1, dailySession }
    const result = migrateStorage(v1) as AppData
    expect(isAppData(result)).toBe(true)
    expect(result.words).toEqual(old.words)
    expect(result.userProgress).toEqual(old.userProgress)
    expect(result.petState).toEqual(old.petState)
    expect('dailySession' in result).toBe(false)
    const session = completed ? result.sessionHistory[0] : result.activeSession!
    expect(session.questionPlan).toEqual(dailySession.questionPlan)
    expect(session.autoPlayedWordIds).toEqual(dailySession.autoPlayedWordIds)
    expect(session.currentQuestionIndex).toBe(dailySession.currentQuestionIndex)
    for (const [id, progress] of Object.entries(old.wordProgress)) expect(result.wordProgress[id]).toMatchObject(progress)
    expect(result.rewardLedger.lessonIds).toContain(dailySession.lessonId)
  })

  it('leaves damaged/unsupported old records intact and refuses invalid skill backups', () => {
    const old = legacyFixture()
    const cases = [{ ...old, wordProgress: null }, { ...old, schemaVersion: 99 },
      { ...old, words: old.words.map(word => ({ ...word, unitId: 'missing' })) }, { ...old, sessionHistory: null }]
    for (const input of cases) {
      const raw = JSON.stringify(input)
      const port = memoryStorage(raw)
      expect(createStorageService(port).load().status).toBe('corrupt')
      expect(port.getItem(STORAGE_KEY)).toBe(raw)
    }
    const valid = migrateStorage(old) as AppData
    const port = memoryStorage(JSON.stringify(valid))
    const before = port.getItem(STORAGE_KEY)
    valid.wordProgress['demo-cat'].listening = 6
    expect(() => createStorageService(port).importBackup(JSON.stringify(valid))).toThrow()
    expect(port.getItem(STORAGE_KEY)).toBe(before)
  })
})
