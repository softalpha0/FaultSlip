'use client'
import { useEffect, useRef } from 'react'
import css from './home.module.css'

/** The phone menu. It opens and closes without JavaScript; with it, a tap on a link or Escape also closes it. */
export function PhoneMenu({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: KeyboardEvent | MouseEvent) => {
      const { current } = menu
      if (!current?.open) return
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return
        current.querySelector('summary')?.focus()
      } else if (current.contains(event.target as Node) && !(event.target as Element).closest('a')) return
      current.open = false
    }
    document.addEventListener('keydown', close)
    document.addEventListener('click', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('click', close)
    }
  }, [])
  return (
    <details className={css.phoneMenu} ref={menu}>
      <summary>Menu</summary>
      <nav aria-label="Menu">{children}</nav>
    </details>
  )
}
