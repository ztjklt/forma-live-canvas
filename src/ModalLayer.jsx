import React, { useLayoutEffect, useRef } from 'react'

// A native modal also makes the canvas inert when this panel is nested
// in the presenter's dialog. The browser restores focus on close.
export function ModalLayer({ label, close, className = 'veil', outside = true, children }) {
  const dialog = useRef(null)
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    el.querySelector('[data-initial-focus]')?.focus({ preventScroll: true })
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={'modal-layer ' + className}
      onPointerDown={(e) => {
        if (outside && e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      {children}
    </dialog>
  )
}
