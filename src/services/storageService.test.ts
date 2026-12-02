import { describe, expect, it } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { STORAGE_KEY, createStorageService, type StoragePort } from './storageService'

function memoryStorage(): StoragePort & { entries: Map<string, string> } {
  const entries = new Map<string, string>()
  return {
    entries,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value) },
    removeItem: key => { entries.delete(key) },
  }
}

describe('StorageService', () => {
  it('seeds valid content once and restores saved progress after reload', () => {
    const port = memoryStorage()
    const service = createStorageService(port)
    const first = service.load()
    expect(first.status).toBe('ready')
    if (first.status !== 'ready') return
    expect(first.data.words).toHaveLength(5)
    service.save({ ...first.data, userProgress: { ...first.data.userProgress, stars: 3 } })
    const reloaded = createStorageService(port).load()
    expect(reloaded.status).toBe('ready')
    if (reloaded.status === 'ready') expect(reloaded.data.userProgress.stars).toBe(3)
  })

  it('preserves corrupt JSON until the user explicitly restores defaults', () => {
    const port = memoryStorage()
    port.setItem(STORAGE_KEY, '{bad json')
    const service = createStorageService(port)
    expect(service.load().status).toBe('corrupt')
    expect(port.getItem(STORAGE_KEY)).toBe('{bad json')
    expect(service.reset().schemaVersion).toBe(3)
    expect(service.load().status).toBe('ready')
  })

  it('refuses unsupported versions and invalid references without overwriting stored data', () => {
    const port = memoryStorage()
    const service = createStorageService(port)
    const future = JSON.stringify({ ...createInitialData(), schemaVersion: 99 })
    port.setItem(STORAGE_KEY, future)
    expect(service.load().status).toBe('corrupt')
    expect(port.getItem(STORAGE_KEY)).toBe(future)

    const broken = createInitialData()
    broken.words[0].unitId = 'missing-unit'
    expect(() => service.save(broken)).toThrow()
    expect(port.getItem(STORAGE_KEY)).toBe(future)
  })

  it('round trips a backup and refuses an invalid backup without changing data', () => {
    const port = memoryStorage()
    const service = createStorageService(port)
    const first = service.load()
    expect(first.status).toBe('ready')
    const backup = service.exportBackup()
    service.reset()
    expect(service.importBackup(backup).courses[0].title).toBe('英语小岛示范课程')
    const before = port.getItem(STORAGE_KEY)
    expect(() => service.importBackup('{"schemaVersion":1}')).toThrow()
    expect(port.getItem(STORAGE_KEY)).toBe(before)
  })
})
