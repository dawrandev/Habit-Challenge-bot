import { AnimatePresence, motion } from 'motion/react'
import { dismiss, useToasts } from '../lib/toast'

const STYLE = {
  success: 'border-approve/40 bg-[#14261c] text-approve',
  error: 'border-reject/40 bg-[#2a1517] text-reject',
  info: 'border-line bg-surface-2 text-text',
} as const

const ICON = { success: '✓', error: '!', info: 'i' } as const

/** Ekran tepasidagi qisqa xabarlar (lib/toast). */
export default function Toaster() {
  const toasts = useToasts()

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] mx-auto flex max-w-md flex-col gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.18 }}
            className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-medium shadow-xl shadow-black/40 ${STYLE[t.kind]}`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-current/15 text-xs font-bold">
              {ICON[t.kind]}
            </span>
            <span className="text-text">{t.text}</span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  )
}
