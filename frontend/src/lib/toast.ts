/*
 * Oddiy global toast — har qanday joydan `toast.error('...')` chaqiriladi,
 * <Toaster /> ko'rsatadi. Xatolar endi jim yutilmaydi.
 */
import { useSyncExternalStore } from 'react'
import { haptic } from './telegram'

export type ToastKind = 'success' | 'error' | 'info'
export type ToastItem = { id: number; kind: ToastKind; text: string }

let items: ToastItem[] = []
let seq = 0
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

function push(kind: ToastKind, text: string, ms = 2600) {
  const id = ++seq
  // Bir xil xabar ketma-ket chiqmasin
  items = [...items.filter((t) => t.text !== text), { id, kind, text }].slice(-3)
  emit()
  if (kind === 'error') haptic.error()
  if (kind === 'success') haptic.success()
  window.setTimeout(() => dismiss(id), ms)
}

export function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export const toast = {
  success: (text: string) => push('success', text),
  error: (text: string) => push('error', text, 3600),
  info: (text: string) => push('info', text),
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => items,
  )
}

/**
 * Backend xatosidan foydalanuvchiga ko'rsatsa bo'ladigan matn.
 * apiFetch xatosi: "409: {\"message\":\"...\"}".
 */
export function errorText(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : ''
  const json = raw.replace(/^\d{3}:\s*/, '')
  try {
    const parsed = JSON.parse(json) as { message?: string; errors?: Record<string, string[]> }
    const first = parsed.errors ? Object.values(parsed.errors)[0]?.[0] : undefined
    const msg = first ?? parsed.message
    // Laravel'ning texnik xabarlari (masalan "Server Error") ko'rsatilmaydi
    if (msg && msg.length < 160 && !/server error|exception|sqlstate/i.test(msg)) return msg
  } catch {
    /* JSON emas */
  }
  if (/^5\d\d/.test(raw) || raw === 'Failed to fetch') return fallback
  return fallback
}
