import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function VoyageDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return <dialog ref={ref} className="dialog voyage-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="voyage-dialog-header">
      <h2 id={titleId}>{title}</h2>
      <button type="button" aria-label={`关闭${title}`} className="voyage-text-button" onClick={onClose}><X size={21} aria-hidden="true" /></button>
    </header>
    {children}
  </dialog>
}
