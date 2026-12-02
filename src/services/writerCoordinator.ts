/** A lifetime Web Lock is the mutual exclusion boundary. Revisions only detect stale snapshots. */
export type WriterState = 'starting' | 'writer' | 'readonly' | 'unsupported'
let state: WriterState = 'starting'
let release: (() => void) | undefined
let acquiring: Promise<WriterState> | undefined
const listeners = new Set<() => void>()
const publish = (next: WriterState) => { state = next; listeners.forEach(listener => listener()) }
export const writerCoordinator = {
  getState: () => state,
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
  assertWriter() { if (state !== 'writer') throw new Error(state === 'unsupported' ? '浏览器不支持安全写入锁，请使用新版 Chrome、Edge 或 Safari，并通过 HTTPS 打开' : '另一页面正在保存，当前页面只读；请关闭另一页面后重新载入') },
  acquire(): Promise<WriterState> {
    if (state === 'writer') return Promise.resolve(state)
    if (acquiring) return acquiring
    if (typeof navigator === 'undefined' || !navigator.locks) { publish('unsupported'); return Promise.resolve(state) }
    acquiring = new Promise<WriterState>(resolve => {
      void navigator.locks.request('english-island-demo:single-writer:v1', { ifAvailable: true }, async lock => {
        if (!lock) { publish('readonly'); resolve(state); return }
        publish('writer'); resolve(state)
        await new Promise<void>(done => { release = done })
      }).catch(() => { publish('unsupported'); resolve(state) })
    }).finally(() => { acquiring = undefined })
    return acquiring
  },
  release() { release?.(); release = undefined; publish('readonly') },
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => writerCoordinator.release())
  window.addEventListener('pageshow', event => { if (event.persisted) void writerCoordinator.acquire() })
}
