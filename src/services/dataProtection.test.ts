import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { parseBackup, createBackupRestorer, recoveryStatus } from './backupService'
import { createStorageService, STORAGE_KEY, type StoragePort } from './storageService'

export function memoryPort(): StoragePort & { entries: Map<string, string>; failKey?: string } {
  const entries = new Map<string, string>()
  const port = { entries, failKey: undefined as string | undefined, getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { if (key === port.failKey) throw new Error('Quota exceeded'); entries.set(key, value) },
    removeItem: (key: string) => { entries.delete(key) } }
  return port
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('data protection regressions', () => {
  it('never seeds demo data over an unreadable store and reopens the original after access is restored', () => {
    const port = memoryPort()
    const original = JSON.stringify(createInitialData())
    port.setItem(STORAGE_KEY, original)
    const read = port.getItem
    port.getItem = () => { throw new Error('Storage unavailable') }
    const service = createStorageService(port)
    expect(service.load().status).toBe('corrupt')
    expect(port.entries.get(STORAGE_KEY)).toBe(original)
    port.getItem = read
    expect(service.load().status).toBe('ready')
    expect(port.entries.get(STORAGE_KEY)).toBe(original)
  })
  it('rejects a later corrupt media before replacing an earlier same-ID original', async () => {
    const original = new Blob(['original'], { type: 'image/png' })
    const files = new Map([['shared', original]])
    const restore = createBackupRestorer(createStorageService(memoryPort()), { restore: async (id, blob) => { files.set(id, blob) } }, async () => {})
    const candidate = { backupVersion: 1, exportedAt: new Date().toISOString(), appData: createInitialData(), media: [
      { id: 'shared', type: 'image/png', base64: 'bmV3' }, { id: 'later', type: 'image/png', base64: 'not!base64' },
    ] }
    await expect((async () => restore(parseBackup(JSON.stringify(candidate))))()).rejects.toThrow()
    expect(await files.get('shared')!.text()).toBe('original')
  })
  it('rejects a second stale page instead of silently discarding the first page textbook change', () => {
    const port = memoryPort()
    const pageA = createStorageService(port), pageB = createStorageService(port)
    const a = pageA.load(), b = pageB.load()
    if (a.status !== 'ready' || b.status !== 'ready') throw new Error('fixture unavailable')
    const edit = structuredClone(a.data); edit.courses[0].title = 'edited textbook'
    pageA.save(edit)
    const stale = structuredClone(b.data); stale.userProgress.stars++
    expect(() => pageB.save(stale)).toThrow()
    expect(JSON.parse(port.getItem(STORAGE_KEY)!).courses[0].title).toBe('edited textbook')
  })
})


describe('staged backup failure boundaries', () => {
  const backup = () => {
    const data = createInitialData()
    data.words[0].imageMediaId = 'shared'
    return { backupVersion: 1 as const, exportedAt: '2026-10-19', appData: data, media: [
      { id: 'shared', type: 'image/png', base64: 'bmV3' }, { id: 'second', type: 'image/png', base64: 'bmV3' },
    ] }
  }
  it.each(['decode', 'second-media', 'commit', 'journal'])('preserves original active raw and same-ID media on %s failure', async point => {
    const port = memoryPort(), service = createStorageService(port)
    service.load()
    const before = port.getItem(STORAGE_KEY)
    const files = new Map([['shared', new Blob(['original'], { type: 'image/png' })]])
    let writes = 0
    const restore = createBackupRestorer(service, { restore: async (id, blob) => {
      if (++writes === 2 && point === 'second-media') throw new Error('media write failed')
      files.set(id, blob)
    } }, async () => { if (point === 'decode') throw new Error('decode failed') })
    if (point === 'commit') port.failKey = STORAGE_KEY
    if (point === 'journal') port.failKey = 'english-island-demo:recovery:v1'
    await expect(restore(backup())).rejects.toThrow()
    expect(port.getItem(STORAGE_KEY)).toBe(before)
    expect(await files.get('shared')!.text()).toBe('original')
    if (point === 'decode' || point === 'journal') expect(writes).toBe(0)
  })
  it('switches only after staging, recovers on restart, retains original blobs and supports re-export references', async () => {
    const port = memoryPort(), service = createStorageService(port)
    service.load()
    const files = new Map([['shared', new Blob(['original'])]])
    const phases: string[] = []
    const data = await createBackupRestorer(service, { restore: async (id, blob) => { files.set(id, blob) } }, async () => {})(backup(), phase => phases.push(phase))
    expect(phases).toEqual(['validating', 'staging', 'committing', 'complete'])
    expect(data.words[0].imageMediaId).not.toBe('shared')
    expect(files.has(data.words[0].imageMediaId!)).toBe(true)
    expect(await files.get('shared')!.text()).toBe('original')
    const restarted = createStorageService(port)
    expect(restarted.load().status).toBe('ready')
    expect(recoveryStatus(restarted)?.committed).toBe(true)
    const reexport = { ...backup(), appData: data, media: [{ id: data.words[0].imageMediaId!, type: 'image/png', base64: 'bmV3' }] }
    expect(parseBackup(JSON.stringify(reexport)).appData.words[0].imageMediaId).toBe(data.words[0].imageMediaId)
  })
  it.each(['abc', 'YQ=', 'YQ==garbage', 'YR=='])('rejects noncanonical/truncated base64 %s', value => {
    const document = backup(); document.media[0].base64 = value
    expect(() => parseBackup(JSON.stringify(document))).toThrow()
  })
  it('rejects duplicate IDs, wrong reference MIME and undecodable data before staging', () => {
    const duplicate = backup(); duplicate.media[1].id = 'shared'
    expect(() => parseBackup(JSON.stringify(duplicate))).toThrow('重复')
    const wrong = backup(); wrong.media[0].type = 'audio/wav'
    expect(() => parseBackup(JSON.stringify(wrong))).toThrow('类型')
  })
})
