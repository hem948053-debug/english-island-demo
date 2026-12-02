import { createId } from '../utils/id'
import { writerCoordinator } from './writerCoordinator'
import { recoveryProtectedMediaIds } from './recoveryMediaGuard'

const DB_NAME = 'english-island-demo-media'
const STORE_NAME = 'files'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('当前浏览器不支持本地图片存储'))
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE_NAME) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('图片数据库无法打开'))
  })
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, setValue: (value: T) => void, reject: (reason: unknown) => void) => void): Promise<T> {
  const db = await openDatabase()
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction
    try { if (mode === 'readwrite') writerCoordinator.assertWriter(); tx = db.transaction(STORE_NAME, mode) }
    catch (cause) { db.close(); reject(cause); return }
    let value: T
    const fail = (reason: unknown) => { db.close(); reject(reason) }
    tx.onerror = () => fail(tx.error ?? new Error('图片存储失败'))
    tx.onabort = () => fail(tx.error ?? new Error('图片存储已取消'))
    tx.oncomplete = () => { db.close(); resolve(value) }
    try { action(tx.objectStore(STORE_NAME), result => { value = result }, reason => { try { tx.abort() } catch { /* already aborted */ } fail(reason) }) }
    catch (cause) { try { tx.abort() } catch { /* already aborted */ } fail(cause) }
  })
}

export const mediaService = {
  async save(file: File): Promise<string> {
    if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
    if (file.size > 8 * 1024 * 1024) throw new Error('图片不能超过 8 MB')
    const mediaId = createId()
    await transaction<void>('readwrite', (store, setValue, reject) => {
      const request = store.put(file, mediaId)
      request.onsuccess = () => setValue()
      request.onerror = () => reject(request.error)
    })
    return mediaId
  },
  async get(mediaId: string): Promise<Blob | undefined> {
    return transaction<Blob | undefined>('readonly', (store, setValue, reject) => {
      const request = store.get(mediaId)
      request.onsuccess = () => setValue(request.result as Blob | undefined)
      request.onerror = () => reject(request.error)
    })
  },
  async remove(mediaId: string): Promise<void> {
    if (recoveryProtectedMediaIds().has(mediaId)) throw new Error('此媒体由恢复日志保留，当前版本或恢复前版本可能需要它；请保留以便回退')
    return transaction<void>('readwrite', (store, setValue, reject) => {
      const request = store.delete(mediaId)
      request.onsuccess = () => setValue()
      request.onerror = () => reject(request.error)
    })
  },
  async restore(mediaId: string, blob: Blob): Promise<void> {
    return transaction<void>('readwrite', (store, setValue, reject) => {
      const request = store.put(blob, mediaId)
      request.onsuccess = () => setValue()
      request.onerror = () => reject(request.error)
    })
  },
  async clear(): Promise<void> {
    return transaction<void>('readwrite', (store, setValue, reject) => {
      const request = store.clear()
      request.onsuccess = () => setValue()
      request.onerror = () => reject(request.error)
    })
  },
  async list(): Promise<string[]> {
    return transaction<string[]>('readonly', (store, setValue, reject) => {
      const request = store.getAllKeys()
      request.onsuccess = () => setValue(request.result.map(String))
      request.onerror = () => reject(request.error)
    })
  },
}
