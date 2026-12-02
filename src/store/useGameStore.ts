import { create } from 'zustand'
import type { AppData } from '../types/app'
import { storageService } from '../services/storageService'
import { writerCoordinator } from '../services/writerCoordinator'

interface GameState {
  data: AppData | null
  storageError: string | null
  saveError: string | null
  pendingData: AppData | null
  retrySave: () => void
  persisted: boolean
  homeUnitId: string | null
  selectHomeUnit: (unitId: string) => void
  hydrate: () => void
  restoreDefaults: () => void
  updateData: (update: (data: AppData) => AppData) => void
}

export const useGameStore = create<GameState>((set, get) => ({
  data: null,
  storageError: null,
  saveError: null,
  pendingData: null,
  persisted: true,
  homeUnitId: null,
  selectHomeUnit: homeUnitId => set({ homeUnitId }),
  hydrate: () => {
    if (get().pendingData) return // A reload must be explicit while a save is pending.
    const result = storageService.load()
    if (result.status === 'corrupt') {
      set({ data: null, storageError: result.message, persisted: false })
    } else {
      set({ data: result.data, storageError: null, persisted: result.persisted, saveError: result.persisted ? null : '当前数据尚未保存，请检查写入权限后重试' })
    }
  },
  restoreDefaults: () => {
    try {
      const data = storageService.reset()
      set({ data, storageError: null, saveError: null, pendingData: null, persisted: true })
    } catch (error) {
      set({ saveError: error instanceof Error ? error.message : '无法写入本地存储', persisted: false })
    }
  },
  updateData: (update) => {
    writerCoordinator.assertWriter()
    if (get().pendingData) throw new Error('还有未保存的更改，请先重试保存或导出')
    const current = get().data
    if (!current) return
    const next = update(current)
    if (next === current) return
    try {
      const saved = storageService.save(next)
      set({ data: saved, persisted: true, saveError: null })
    } catch (error) {
      set({ pendingData: next, saveError: error instanceof Error ? error.message : '保存失败', persisted: false })
      throw error
    }
  },
  retrySave: () => {
    const candidate = get().pendingData ?? get().data
    if (!candidate) return
    try { const data = storageService.save(candidate); set({ data, pendingData: null, saveError: null, persisted: true }) }
    catch (error) { set({ saveError: error instanceof Error ? error.message : '保存失败', persisted: false }) }
  },
}))
