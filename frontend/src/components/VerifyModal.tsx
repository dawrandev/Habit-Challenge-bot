import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { photoUrl } from '../lib/api'
import { confirmAction, haptic } from '../lib/telegram'

export type VerifyItem = {
  rivalName: string
  icon: string
  label: string
  fileId?: string | null
  submittedAt?: string | null
  note?: string | null
  /** Isbot qaysi kun uchun ('YYYY-MM-DD') */
  day?: string | null
  /** Duel/missiya nomi */
  contextTitle?: string | null
}

function localISO(d: Date): string {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function dayMonth(t: TFunction, iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-')
  const months = t('flowDates.months', { returnObjects: true }) as unknown
  const name = Array.isArray(months) ? String(months[Number(m) - 1] ?? m) : m
  return t('flowDates.dayMonth', { d: Number(d), m: name })
}

/** "Bugun" / "Kecha" / "12-dek" — qurilma kuniga nisbatan. */
function relDay(t: TFunction, iso: string): { rel: 'today' | 'yesterday' | null; text: string } {
  const now = new Date()
  const today = localISO(now)
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  if (iso === today) return { rel: 'today', text: t('flowDates.today') }
  if (iso === localISO(y)) return { rel: 'yesterday', text: t('flowDates.yesterday') }
  return { rel: null, text: dayMonth(t, iso) }
}

/** Yuborilgan payt: "Bugun 21:14" / "Kecha 23:40" / "12-dek 09:05". */
function sentAt(t: TFunction, iso?: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  return t('verify2.at', { when: relDay(t, localISO(d)).text, time })
}

function forDay(t: TFunction, day?: string | null): string | null {
  if (!day) return null
  const r = relDay(t, day.slice(0, 10))
  if (r.rel === 'today') return t('verify2.forToday')
  if (r.rel === 'yesterday') return t('verify2.forYesterday')
  return t('verify2.forDay', { date: r.text })
}

export default function VerifyModal({
  item,
  busy,
  remaining = 0,
  onClose,
  onApprove,
  onReject,
}: {
  item: VerifyItem | null
  busy?: boolean
  /** Bundan keyin navbatda yana nechta isbot bor */
  remaining?: number
  onClose: () => void
  onApprove: () => void
  onReject: () => void
}) {
  const { t } = useTranslation()
  const [imgError, setImgError] = useState(false)

  const src = photoUrl(item?.fileId)
  const when = sentAt(t, item?.submittedAt)
  const dayText = forDay(t, item?.day)

  // Yangi element ochilganda rasm xatosini tozalash
  useEffect(() => {
    setImgError(false)
  }, [item?.fileId])

  async function reject() {
    if (!item || busy) return
    haptic.warning()
    const ok = await confirmAction({
      title: t('verify2.rejectTitle'),
      message: t('verify2.rejectConfirm', { name: item.rivalName }),
      confirm: t('verify2.reject'),
      cancel: t('verify2.cancel'),
      destructive: true,
    })
    if (ok) onReject()
  }

  return (
    <AnimatePresence>
      {item && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-md flex-col rounded-t-3xl border border-line bg-surface"
          >
            {/* Kontent — uzun bo'lsa o'zi aylanadi, tugmalar joyida qoladi */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-3">
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />

              {/* Kim · qaysi odat · qaysi kun */}
              <div className="mb-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-2xl">
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg">{item.label}</p>
                  <p className="truncate text-xs text-muted">
                    <span className="font-semibold text-rival">{item.rivalName}</span>
                    {item.contextTitle && ` · ${item.contextTitle}`}
                  </p>
                </div>
              </div>

              {(dayText || when) && (
                <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
                  {dayText && (
                    <span className="rounded-full bg-surface-2 px-2.5 py-1 font-medium text-text">📅 {dayText}</span>
                  )}
                  {when && (
                    <span className="rounded-full bg-surface-2 px-2.5 py-1 text-muted">
                      {t('verify2.sentAt', { when })}
                    </span>
                  )}
                </div>
              )}

              <div className="mb-3 w-full overflow-hidden rounded-2xl bg-bg">
                {src && !imgError ? (
                  <img
                    src={src}
                    alt={item.label}
                    onError={() => setImgError(true)}
                    className="mx-auto block max-h-[58dvh] w-full object-contain"
                  />
                ) : (
                  <div className="grid aspect-square w-full place-items-center gap-2 text-center">
                    <div>
                      <p className="text-6xl opacity-40">{item.icon}</p>
                      {imgError && <p className="mt-2 text-xs text-muted">{t('verify2.noPhoto')}</p>}
                    </div>
                  </div>
                )}
              </div>

              {item.note && (
                <div className="mb-3 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm break-words select-text">
                  <span className="mr-1">💬</span>
                  {item.note}
                </div>
              )}

              <p className="text-center text-sm font-medium">
                {t('verify2.question', { name: item.rivalName })}
              </p>
              <p className="mt-0.5 mb-3 text-center text-xs text-muted">
                {t('verify2.autoHint')}
                {remaining > 0 && ` · ${t('verify2.left', { count: remaining })}`}
              </p>
            </div>

            {/* Tugmalar — doim pastda */}
            <div className="flex gap-3 border-t border-line bg-surface px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={busy}
                onClick={reject}
                className="min-h-12 flex-1 rounded-2xl border border-reject/60 py-3 font-semibold text-reject transition active:scale-[0.98] disabled:opacity-50"
              >
                ✕ {t('verify2.reject')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onApprove}
                className="min-h-12 flex-[1.4] rounded-2xl bg-approve py-3 font-semibold text-bg transition active:scale-[0.98] disabled:opacity-50"
              >
                {busy ? '…' : `✓ ${t('verify2.approve')}`}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
