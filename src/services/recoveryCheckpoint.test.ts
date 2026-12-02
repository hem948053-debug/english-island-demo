import { describe, expect, it, vi, afterEach } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { createStorageService, STORAGE_KEY, type StoragePort } from './storageService'
import { createBackupRestorer, recoveryStatus, rollbackStoredRecovery, RECOVERY_KEY, RECOVERY_ROLLBACK_KEY } from './backupService'
import { recoveryProtectedMediaIds } from './recoveryMediaGuard'

function fixture() {
  const entries = new Map<string, string>()
  const port: StoragePort = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => { entries.set(key, value) }, removeItem: key => { entries.delete(key) } }
  const storage = createStorageService(port)
  const original = createInitialData(); original.words[0].imageMediaId = 'original-image'
  storage.replace(original)
  const originalRaw = storage.raw()!
  const files = new Map([['original-image', new Blob(['original'])]])
  const media = { restore: async (id: string, blob: Blob) => { files.set(id, blob) } }
  const backup = (title: string) => {
    const appData = createInitialData(); appData.courses[0].title = title; appData.words[0].imageMediaId = 'image'
    return { backupVersion: 1 as const, exportedAt: '2026-10-20', appData, media: [
      { id: 'image', type: 'image/png', base64: 'bmV3' }, { id: 'second', type: 'image/png', base64: 'bmV3' },
    ] }
  }
  return { port, storage, originalRaw, files, media, backup }
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('F3: in-flight recovery and successful rollback checkpoint are separate', () => {
  it.each(['decode', 'second-media', 'journal', 'commit'] as const)('keeps O rollback after A succeeds and B fails at %s, including restart and media protection', async point => {
    const { port, storage, originalRaw, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const aRaw = storage.raw(), checkpoint = port.getItem(RECOVERY_ROLLBACK_KEY)
    let writes = 0
    const set = port.setItem
    port.setItem = (key, value) => { if (point === 'journal' && key === RECOVERY_KEY || point === 'commit' && key === STORAGE_KEY) throw new Error('quota'); set(key, value) }
    await expect(createBackupRestorer(storage, { restore: async (id, blob) => { if (point === 'second-media' && ++writes === 2) throw new Error('media'); await media.restore(id, blob) } },
      async () => { if (point === 'decode') throw new Error('decode') })(backup('B'))).rejects.toThrow()
    port.setItem = set
    expect(storage.raw()).toBe(aRaw)
    expect(port.getItem(RECOVERY_ROLLBACK_KEY)).toBe(checkpoint)
    const restarted = createStorageService(port)
    expect(recoveryStatus(restarted)?.canRollback).toBe(true)
    vi.stubGlobal('localStorage', port)
    expect(recoveryProtectedMediaIds().has('original-image')).toBe(true)
    expect(JSON.stringify(rollbackStoredRecovery(restarted))).toBe(originalRaw)
    expect(recoveryStatus(restarted)?.canRollback).toBe(false)
  })
  it('pins a legacy single-journal rollback before starting another attempt', async () => {
    const { port, storage, originalRaw, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    port.removeItem(RECOVERY_ROLLBACK_KEY) // Simulate an archive written by the earlier version.
    await expect(createBackupRestorer(storage, { restore: async () => { throw new Error('B failed') } }, async () => {})(backup('B'))).rejects.toThrow()
    expect(recoveryStatus(createStorageService(port))?.rollback?.previousRaw).toBe(originalRaw)
    expect(JSON.stringify(rollbackStoredRecovery(createStorageService(port)))).toBe(originalRaw)
  })
  it('refuses to overwrite a legacy checkpoint when reserving its independent key fails', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    port.removeItem(RECOVERY_ROLLBACK_KEY)
    const aRaw = storage.raw(), journal = port.getItem(RECOVERY_KEY)
    const set = port.setItem
    port.setItem = (key, value) => { if (key === RECOVERY_ROLLBACK_KEY) throw new Error('quota'); set(key, value) }
    await expect(createBackupRestorer(storage, media, async () => {})(backup('B'))).rejects.toThrow()
    expect(storage.raw()).toBe(aRaw)
    expect(port.getItem(RECOVERY_KEY)).toBe(journal)
    expect(recoveryStatus(storage)?.canRollback).toBe(true)
  })
  it('uses the committed journal after checkpoint/final-log writes fail; protects it before a third attempt', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const aRaw = storage.raw(), set = port.setItem
    port.setItem = (key, value) => {
      if (key === RECOVERY_ROLLBACK_KEY || key === RECOVERY_KEY && JSON.parse(value).phase === 'complete') throw new Error('quota')
      set(key, value)
    }
    const b = await createBackupRestorer(storage, media, async () => {})(backup('B'))
    expect(recoveryStatus(storage)?.rollback?.generation).toBe(b.recoveryGeneration)
    expect(recoveryStatus(storage)?.canRollback).toBe(true)
    // No room to pin B: a further attempt must stop before replacing its journal.
    await expect(createBackupRestorer(storage, media, async () => {})(backup('C'))).rejects.toThrow()
    expect(storage.raw()).toBe(JSON.stringify(b))
    port.setItem = set
    await expect(createBackupRestorer(storage, { restore: async () => { throw new Error('C media') } }, async () => {})(backup('C'))).rejects.toThrow()
    expect(JSON.stringify(rollbackStoredRecovery(createStorageService(port)))).toBe(aRaw)
  })
  it('refresh during B staging retains both A rollback and B staged-media guards', async () => {
    const { port, storage, originalRaw, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const pending = createBackupRestorer(storage, { restore: async () => { throw new Error('interrupted') } }, async () => {})(backup('B'))
    await expect(pending).rejects.toThrow()
    const journal = JSON.parse(port.getItem(RECOVERY_KEY)!)
    journal.phase = 'staging'; port.setItem(RECOVERY_KEY, JSON.stringify(journal))
    vi.stubGlobal('localStorage', port)
    const ids = recoveryProtectedMediaIds()
    expect(ids.has('original-image')).toBe(true)
    expect(journal.stagedIds.every((id: string) => ids.has(id))).toBe(true)
    expect(JSON.stringify(rollbackStoredRecovery(createStorageService(port)))).toBe(originalRaw)
  })
  it('updates the one-step checkpoint only after B commits and keeps A as the new rollback', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const aRaw = storage.raw()
    await createBackupRestorer(storage, media, async () => {})(backup('B'))
    expect(recoveryStatus(storage)?.rollback?.previousRaw).toBe(aRaw)
    expect(JSON.stringify(rollbackStoredRecovery(createStorageService(port)))).toBe(aRaw)
  })
  it('preserves the active version and checkpoint when rollback itself cannot be saved', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const aRaw = storage.raw(), point = port.getItem(RECOVERY_ROLLBACK_KEY), set = port.setItem
    port.setItem = (key, value) => { if (key === STORAGE_KEY) throw new Error('rollback quota'); set(key, value) }
    expect(() => rollbackStoredRecovery(storage)).toThrow('quota')
    expect(storage.raw()).toBe(aRaw)
    expect(port.getItem(RECOVERY_ROLLBACK_KEY)).toBe(point)
    expect(recoveryStatus(storage)?.canRollback).toBe(true)
  })
  it('rechecks a corrupted previous version before rollback without replacing the active data', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    const aRaw = storage.raw()
    for (const key of [RECOVERY_KEY, RECOVERY_ROLLBACK_KEY]) {
      const journal = JSON.parse(port.getItem(key)!); journal.previousRaw = '{"bad":true}'; port.setItem(key, JSON.stringify(journal))
    }
    expect(() => rollbackStoredRecovery(storage)).toThrow('恢复前版本不可读取')
    expect(storage.raw()).toBe(aRaw)
  })
  it('still protects rollback media and allows rollback when the newer attempt journal is malformed', async () => {
    const { port, storage, media, backup } = fixture()
    await createBackupRestorer(storage, media, async () => {})(backup('A'))
    port.setItem(RECOVERY_KEY, '{broken')
    vi.stubGlobal('localStorage', port)
    expect(recoveryProtectedMediaIds().has('original-image')).toBe(true)
    expect(recoveryStatus(createStorageService(port))?.canRollback).toBe(true)
  })
})
