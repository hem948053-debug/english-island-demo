import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import { migrateStorage } from './migrationService'
import { isAppData } from '../utils/validation'
import { writerCoordinator } from './writerCoordinator'
import { RECOVERY_KEY, RECOVERY_ROLLBACK_KEY } from './recoveryJournal'
import { appPlatform } from './appPlatform'

export const STORAGE_KEY = 'english-island-demo:v1'

export type LoadResult =
  | { status: 'ready'; data: AppData; persisted: boolean }
  | { status: 'corrupt'; message: string }

export interface StoragePort {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function browserStorage(): StoragePort {
  if (typeof window === 'undefined') throw new Error('本地存储不可用')
  return window.localStorage
}

/** Injected ports support deterministic tests; production writes use storageService with Web Lock authority. */
export function createStorageService(storage: StoragePort, assertWrite = () => {}, revisioned = false) {
  let observed: string | null | undefined
  const check = () => {
    assertWrite()
    const raw = storage.getItem(STORAGE_KEY)
    if (observed !== undefined && raw !== observed) throw new Error('数据已被另一页面更新，请重新载入；未保存内容仍保留')
    return raw
  }
  const replace = (data: AppData): AppData => {
    if (!isAppData(data)) throw new Error('拒绝保存无效的学习数据')
    const raw = check()
    let revision = 0
    try { const saved = JSON.parse(raw ?? '{}').storageRevision; if (Number.isSafeInteger(saved) && saved >= 0) revision = saved } catch { /* Explicit recovery preserves corrupt raw in its journal. */ }
    if (revisioned && revision >= Number.MAX_SAFE_INTEGER) throw new Error('存储修订号超出范围，请导出备份后联系维护者')
    const next = revisioned ? { ...data, storageRevision: revision + 1 } : data
    const serialized = JSON.stringify(next)
    storage.setItem(STORAGE_KEY, serialized)
    observed = serialized
    return next
  }
  return {
    port: storage,
    writeAux: (key: string, value: string) => { assertWrite(); storage.setItem(key, value) },
    removeAux: (key: string) => { assertWrite(); storage.removeItem(key) },
    replace,
    raw: () => storage.getItem(STORAGE_KEY),
    capture: () => { observed = storage.getItem(STORAGE_KEY) },
    load(): LoadResult {
      try {
        const raw = storage.getItem(STORAGE_KEY)
        observed = raw
        if (raw === null) {
          const data = appPlatform().initialData?.() ?? createInitialData()
          try {
            const saved = replace(data)
            return { status: 'ready', data: saved, persisted: true }
          } catch {
            return { status: 'ready', data, persisted: false }
          }
        }
        const data: unknown = migrateStorage(JSON.parse(raw) as unknown)
        if (!isAppData(data)) throw new Error('学习数据结构不完整')
        return { status: 'ready', data, persisted: true }
      } catch (error) {
        return { status: 'corrupt', message: error instanceof Error ? error.message : '学习数据无法读取' }
      }
    },
    save(data: AppData): AppData {
      if (!isAppData(data)) throw new Error('拒绝保存无效的学习数据')
      const raw = check()
      if (raw) {
        const current = JSON.parse(raw) as AppData
        if (revisioned && (data.storageRevision ?? 0) !== (current.storageRevision ?? 0)) throw new Error('保存版本已过期，请重新载入；未保存内容仍保留')
      }
      return replace(data)
    },
    exportBackup(): string {
      const result = this.load()
      if (result.status !== 'ready') throw new Error('学习数据无法备份')
      return JSON.stringify(result.data, null, 2)
    },
    importBackup(raw: string): AppData {
      const candidate: unknown = migrateStorage(JSON.parse(raw) as unknown)
      if (!isAppData(candidate)) throw new Error('备份文件结构不完整')
      return replace(candidate)
    },
    reset(): AppData {
      const data = appPlatform().initialData?.() ?? createInitialData()
      return replace(data)
    },
    clear(): void {
      check(); storage.removeItem(STORAGE_KEY); observed = null
    },
  }
}

let browserService: ReturnType<typeof createStorageService> | undefined
let operation = false
const service = () => browserService ??= createStorageService(browserStorage(), () => { writerCoordinator.assertWriter(); if (operation) throw new Error('正在恢复数据，请等待完成') }, true)
export const storageService = {
  load: (): LoadResult => {
    try {
      return service().load()
    } catch {
      return { status: 'corrupt', message: '浏览器本地存储不可访问，请恢复权限后重新载入；原存档未改动' }
    }
  },
  save: (data: AppData): AppData => service().save(data),
  reset: (): AppData => service().reset(),
  exportBackup: (): string => service().exportBackup(),
  importBackup: (raw: string): AppData => service().importBackup(raw),
  clear: (): void => service().clear(),
  clearRecoveryJournal: (): void => { service().removeAux(RECOVERY_KEY); service().removeAux(RECOVERY_ROLLBACK_KEY) },
  async exclusive<T>(action: (storage: ReturnType<typeof createStorageService>) => Promise<T>): Promise<T> {
    writerCoordinator.assertWriter()
    if (operation) throw new Error('另一项恢复正在进行')
    operation = true
    try { return await action(createStorageService(browserStorage(), () => writerCoordinator.assertWriter(), true)) }
    finally { operation = false; browserService = undefined }
  },
}
