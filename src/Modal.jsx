import { useLanguage } from './Language'
import React, { useId, useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, children, onClose, className = '', closeDisabled = false }) {
  const { t } = useLanguage()
  const dialog = useRef(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => { if (node.open) node.close() }
  }, [])

  return <dialog className={`dialog ${className}`} ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!closeDisabled) onClose() }}
    onClick={event => { if (!closeDisabled && event.target === event.currentTarget) onClose() }}>
    <div className="dialog-inner">
      <div className="dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label={t('Close dialog')} disabled={closeDisabled} onClick={onClose}><X size={21} /></button>
      </div>
      {children}
    </div>
  </dialog>
}
