import { afterEach, describe, expect, it, vi } from 'vitest'
import { createId } from './id'
import { createInitialData } from '../data/demoCourse'
import { beginSession } from '../services/sessionService'

afterEach(() => vi.unstubAllGlobals())
describe('LAN-safe record identifiers', () => {
  it('uses native UUID when available', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'native-id' })
    expect(createId()).toBe('native-id')
  })
  it('uses random bytes without the secure-context UUID API', () => {
    const native = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => native.getRandomValues(bytes) })
    const ids = Array.from({ length: 1000 }, createId)
    expect(new Set(ids).size).toBe(1000)
    expect(ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))).toBe(true)
  })
  it('does not collide even when all crypto APIs are missing', () => {
    vi.stubGlobal('crypto', undefined)
    expect(new Set(Array.from({ length: 1000 }, createId)).size).toBe(1000)
  })
  it('starts and restores a new lesson on HTTP LAN without changing textbook content', () => {
    vi.stubGlobal('crypto', {})
    const data = createInitialData()
    const before = structuredClone(data)
    const started = beginSession(data, '2026-10-10')
    expect(started.activeSession?.id).toBeTruthy()
    expect(started.words).toEqual(before.words)
    expect(data).toEqual(before)
    expect(beginSession(started, '2026-10-10')).toBe(started)
  })
})
