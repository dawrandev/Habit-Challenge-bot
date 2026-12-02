import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { copyText, haptic, shareLink } from '../lib/telegram'
import { toast } from '../lib/toast'

/**
 * Yaratilgandan keyingi ekran: asosiy amal — Telegram'da yuborish,
 * ikkinchisi — havolani nusxalash, oxirida — yaratilgan sahifaga o'tish.
 */
export default function CreateShareSuccess({
  emoji,
  title,
  body,
  hint,
  link,
  ready,
  shareText,
  shareLabel,
  goLabel,
  goTo,
  tone = 'you',
}: {
  emoji: string
  title: string
  body: string
  hint?: string
  link: string
  ready: boolean
  shareText: string
  shareLabel: string
  goLabel: string
  goTo: string
  tone?: 'you' | 'witness'
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const primary = tone === 'witness' ? 'bg-witness' : 'bg-you'
  const linkText = tone === 'witness' ? 'text-witness' : 'text-you'

  async function copy() {
    if (!ready) return
    const ok = await copyText(link)
    if (ok) {
      haptic.success()
      setCopied(true)
    } else {
      haptic.error()
      toast.error(t('create2.copyFailed'))
    }
  }

  return (
    <div className="grid flex-1 place-items-center px-6 py-8 text-center">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full"
      >
        <p className="mb-2 text-5xl">{emoji}</p>
        <h1 className="mb-2 font-display text-2xl">{title}</h1>
        <p className="mb-1 text-sm text-muted">{body}</p>
        {hint && <p className="mb-1 text-xs text-muted">{hint}</p>}

        <div
          className={`mt-4 mb-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm break-all select-text ${linkText}`}
        >
          {ready ? link : t('create2.linkLoading')}
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            haptic.tap()
            shareLink(link, shareText)
          }}
          className={`mb-2 w-full rounded-2xl py-4 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-50 ${primary}`}
        >
          {shareLabel}
        </button>
        <button
          type="button"
          disabled={!ready}
          onClick={copy}
          className="w-full rounded-2xl border border-line bg-surface py-3.5 text-sm font-semibold text-text transition active:scale-[0.98] disabled:opacity-50"
        >
          {copied ? `✓ ${t('create2.copied')}` : t('create2.copy')}
        </button>

        <Link
          to={goTo}
          replace
          className="mt-4 inline-flex min-h-11 items-center px-3 text-sm text-muted underline underline-offset-2"
        >
          {goLabel} →
        </Link>
      </motion.div>
    </div>
  )
}
