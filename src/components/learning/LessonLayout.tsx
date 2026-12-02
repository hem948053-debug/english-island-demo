import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function LessonLayout({ unitTitle, current, total, onExit, children, footer }: {
  unitTitle: string; current: number; total: number; onExit: () => void; children: ReactNode; footer: ReactNode
}) {
  const [visibleHeight, setVisibleHeight] = useState<number>()
  useEffect(() => {
    const viewport = window.visualViewport
    const update = () => setVisibleHeight(Math.min(window.innerHeight, viewport?.height ?? window.innerHeight))
    update(); viewport?.addEventListener('resize', update); window.addEventListener('resize', update)
    return () => { viewport?.removeEventListener('resize', update); window.removeEventListener('resize', update) }
  }, [])
  return <main className="lesson-layout" style={visibleHeight ? { height: visibleHeight } : undefined}>
    <header className="lesson-header">
      <div className="lesson-topline"><button className="lesson-exit" onClick={onExit} aria-label="退出课程"><X size={24} strokeWidth={2.5} /></button><strong>{unitTitle}</strong><span>{current} / {total}</span></div>
      <div className="lesson-progress" role="progressbar" aria-label="本节课进度" aria-valuenow={current} aria-valuemin={0} aria-valuemax={total}><span style={{ width: `${Math.round(current / Math.max(1, total) * 100)}%` }} /></div>
    </header>
    <div className="lesson-main">{children}</div>
    <div className="lesson-footer">{footer}</div>
  </main>
}
