/** 화면 아래 알림 (App.tsx에서 나눔): 띄우기 · 저절로 닫기와, 다른 화면이 보낸 알림(flash.ts의 FLASH_EVENT) 받기 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { FLASH_EVENT, noteError, type FlashAction, type FlashMessage } from './flash'

export function useFlashToast() {
  const [toast, setToast] = useState<FlashMessage | null>(null); const toastTimer = useRef<number | undefined>(undefined)
  const flash = useCallback((message: string, action?: FlashAction, error?: boolean) => {
    setToast({ message, action, error }); if (error) noteError(message)
    window.clearTimeout(toastTimer.current)
    if (!error) toastTimer.current = window.setTimeout(() => setToast(null), action ? 8000 : 2200)
  }, []); useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  useEffect(() => {
    const show = (event: Event) => { const { message, action, error } = (event as CustomEvent<FlashMessage>).detail; flash(message, action, error) }
    window.addEventListener(FLASH_EVENT, show)
    return () => window.removeEventListener(FLASH_EVENT, show)
  }, [flash])
  const closeToast = () => { window.clearTimeout(toastTimer.current); setToast(null) }
  return { toast, flash, closeToast }
}
